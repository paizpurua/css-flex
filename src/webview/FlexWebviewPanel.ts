import * as path from 'path';
import * as vscode from 'vscode';
import { isContainerProp, isItemProp } from '../model/defaults';
import { FlexContainerProp } from '../model/FlexContainerConfig';
import { ruleKey } from '../parsing/ruleKeys';
import { IRuleLocator, ParsedRule, StyleSyntax } from '../parsing/types';
import { mapAnchor } from '../sync/anchorTracking';
import { CodeSyncService, ruleAnchor, SyncResult } from '../sync/CodeSyncService';
import { VscodeDocumentPort } from '../sync/VscodeDocumentPort';
import {
  DeclaredValues,
  ExtensionToWebview,
  ItemCandidate,
  ItemDeclaredValues,
  parseWebviewMessage,
  WebviewToExtension,
} from './messages';

const VIEW_TYPE = 'cssFlex.visualEditor';
const REFRESH_DEBOUNCE_MS = 150;

/** Owns the webview, keeps it bound to one rule of one document and mirrors changes both ways. */
export class FlexWebviewPanel implements vscode.Disposable {
  private static current: FlexWebviewPanel | undefined;

  static createOrShow(
    extensionUri: vscode.Uri,
    locator: IRuleLocator,
    sync: CodeSyncService,
    document: vscode.TextDocument,
    syntax: StyleSyntax,
    rule: ParsedRule
  ): void {
    const existing = FlexWebviewPanel.current;
    if (existing) {
      existing.bind(document, syntax, ruleAnchor(rule));
      existing.panel.reveal(undefined, true);
      return;
    }
    FlexWebviewPanel.current = new FlexWebviewPanel(extensionUri, locator, sync, document, syntax, ruleAnchor(rule));
  }

  private readonly panel: vscode.WebviewPanel;
  private readonly disposables: vscode.Disposable[] = [];
  private document: vscode.TextDocument;
  private syntax: StyleSyntax;
  private anchor: number;
  private ready = false;
  private refreshTimer: NodeJS.Timeout | undefined;
  /** Serializes edits so that rapid interactions never act on stale text. */
  private queue: Promise<void> = Promise.resolve();

  private constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly locator: IRuleLocator,
    private readonly sync: CodeSyncService,
    document: vscode.TextDocument,
    syntax: StyleSyntax,
    anchor: number
  ) {
    this.document = document;
    this.syntax = syntax;
    this.anchor = anchor;

    this.panel = vscode.window.createWebviewPanel(
      VIEW_TYPE,
      'Flexbox',
      { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
      {
        enableScripts: true,
        localResourceRoots: [
          vscode.Uri.joinPath(extensionUri, 'media'),
          vscode.Uri.joinPath(extensionUri, 'out', 'webview'),
        ],
      }
    );
    this.panel.webview.html = this.buildHtml(this.panel.webview);

    this.disposables.push(
      this.panel.onDidDispose(() => this.dispose()),
      this.panel.webview.onDidReceiveMessage((raw: unknown) => {
        const msg = parseWebviewMessage(raw);
        if (msg) this.enqueue(() => this.handle(msg));
      }),
      vscode.workspace.onDidChangeTextDocument((e) => {
        if (e.document !== this.document) return;
        const next = mapAnchor(this.anchor, e.contentChanges);
        if (next === undefined) {
          this.post({ type: 'ruleLost' });
          return;
        }
        this.anchor = next;
        this.scheduleRefresh();
      }),
      vscode.workspace.onDidCloseTextDocument((d) => {
        if (d === this.document) this.post({ type: 'ruleLost' });
      })
    );
  }

  dispose(): void {
    if (FlexWebviewPanel.current === this) FlexWebviewPanel.current = undefined;
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    this.panel.dispose();
    this.disposables.forEach((d) => d.dispose());
  }

  private bind(document: vscode.TextDocument, syntax: StyleSyntax, anchor: number): void {
    this.document = document;
    this.syntax = syntax;
    this.anchor = anchor;
    this.refresh();
  }

  // ───────────── messages from the webview ─────────────

  private enqueue(task: () => Promise<void>): void {
    this.queue = this.queue.then(task).catch((err: unknown) => {
      console.error('[CSS Flex]', err);
    });
  }

  private async handle(msg: WebviewToExtension): Promise<void> {
    const port = new VscodeDocumentPort(this.document, this.syntax);
    switch (msg.type) {
      case 'ready':
        this.ready = true;
        this.refresh();
        return;
      case 'setProperty':
        return this.afterEdit(await this.sync.setProperty(port, this.anchor, msg.prop, msg.value));
      case 'resetProperty':
        return this.afterEdit(await this.sync.resetProperties(port, this.anchor, [msg.prop]));
      case 'resetAll': {
        const rule = this.locator.locateRuleAt(this.document.getText(), this.anchor, this.syntax);
        const props = (rule?.declarations ?? []).map((d) => d.prop).filter(isContainerProp);
        return this.afterEdit(await this.sync.resetProperties(port, this.anchor, [...new Set(props)]));
      }
      case 'setItemProperty':
        return this.afterItemEdit(await this.sync.setItemProperty(port, msg.key, msg.prop, msg.value));
      case 'resetItemProperty':
        return this.afterItemEdit(await this.sync.resetItemProperty(port, msg.key, msg.prop));
      case 'createItemRule': {
        const created = await this.sync.createItemRule(port, this.anchor, msg.index);
        if (created.ok) this.post({ type: 'bindItem', itemId: msg.itemId, key: created.key });
        return this.afterItemEdit(created.ok ? { ok: true, changed: true } : created);
      }
      case 'copy':
        await vscode.env.clipboard.writeText(msg.text);
        vscode.window.setStatusBarMessage('CSS Flex: declarations copied to the clipboard', 2500);
        return;
    }
  }

  private afterEdit(result: SyncResult): void {
    if (!result.ok) {
      if (result.reason === 'rule-not-found') this.post({ type: 'ruleLost' });
      else void vscode.window.showWarningMessage(`CSS Flex: the change could not be applied (${result.reason}).`);
    }
    // Always send the authoritative state: it reverts the webview's optimistic update on failure.
    this.refresh();
  }

  /** A missing bound rule only affects that item, so the container stays bound. */
  private afterItemEdit(result: SyncResult | { ok: false; reason: 'rule-not-found' | 'edit-rejected' }): void {
    if (!result.ok) {
      const text =
        result.reason === 'rule-not-found'
          ? 'the rule bound to this item no longer exists. Pick another rule.'
          : `the change could not be applied (${result.reason}).`;
      void vscode.window.showWarningMessage(`CSS Flex: ${text}`);
    }
    this.refresh();
  }


  // ───────────── state to the webview ─────────────

  private scheduleRefresh(): void {
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    this.refreshTimer = setTimeout(() => this.refresh(), REFRESH_DEBOUNCE_MS);
  }

  private refresh(): void {
    const text = this.document.getText();
    const rule = this.locator.locateRuleAt(text, this.anchor, this.syntax);
    if (!rule) {
      this.post({ type: 'ruleLost' });
      return;
    }
    const declared: DeclaredValues = {};
    for (const d of rule.declarations) {
      if (isContainerProp(d.prop)) declared[d.prop as FlexContainerProp] = d.value; // the last one wins
    }
    this.panel.title = `Flexbox · ${rule.fullSelector}`;
    this.post({
      type: 'state',
      selector: rule.fullSelector,
      fileName: path.basename(this.document.fileName),
      declared,
      usesMixins: rule.usesMixins,
      candidates: this.listCandidates(text, rule),
    });
  }

  /** Every other selector rule in the document, labelled and keyed so that items can bind to them. */
  private listCandidates(text: string, container: ParsedRule): ItemCandidate[] {
    const rules = this.locator.listRules(text, this.syntax);
    const seen = new Map<string, number>();
    const candidates: ItemCandidate[] = [];
    for (const r of rules) {
      const occurrence = seen.get(r.fullSelector) ?? 0;
      seen.set(r.fullSelector, occurrence + 1);
      if (r.bodyRange.start === container.bodyRange.start) continue;
      const declared: ItemDeclaredValues = {};
      for (const d of r.declarations) {
        if (isItemProp(d.prop)) declared[d.prop] = d.value; // the last one wins
      }
      candidates.push({
        key: ruleKey(rules, r) ?? '',
        label: occurrence === 0 ? r.fullSelector : `${r.fullSelector} (${occurrence + 1})`,
        selector: r.fullSelector,
        declared,
      });
    }
    return candidates;
  }


  private post(message: ExtensionToWebview): void {
    if (this.ready) void this.panel.webview.postMessage(message);
  }

  // ───────────── HTML ─────────────

  private buildHtml(webview: vscode.Webview): string {
    const nonce = createNonce();
    const css = webview.asWebviewUri(vscode.Uri.joinPath(this.extensionUri, 'media', 'webview.css'));
    const js = webview.asWebviewUri(vscode.Uri.joinPath(this.extensionUri, 'out', 'webview', 'main.js'));
    const csp = [
      "default-src 'none'",
      `style-src ${webview.cspSource}`,
      `font-src ${webview.cspSource}`,
      `script-src 'nonce-${nonce}'`,
      `img-src ${webview.cspSource} data:`,
    ].join('; ');
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="${csp}">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link href="${css}" rel="stylesheet">
  <title>Flexbox</title>
</head>
<body>
  <div id="app"></div>
  <script nonce="${nonce}" src="${js}"></script>
</body>
</html>`;
  }
}

function createNonce(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  for (let i = 0; i < 32; i++) out += chars.charAt(Math.floor(Math.random() * chars.length));
  return out;
}
