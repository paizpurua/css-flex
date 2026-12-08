import * as vscode from 'vscode';
import { IRuleLocator, syntaxFromLanguageId } from '../parsing/types';
import { CodeSyncService } from '../sync/CodeSyncService';
import { FlexWebviewPanel } from '../webview/FlexWebviewPanel';

export const COMMAND_OPEN = 'cssFlex.openVisualEditor';
/** Opens the editor for the flex rule at an offset; used by CodeLens and code actions. */
export const COMMAND_OPEN_AT = 'cssFlex.openVisualEditorAt';
export const CONTEXT_IN_FLEX_RULE = 'cssFlex.inFlexRule';

export function registerCommands(
  context: vscode.ExtensionContext,
  locator: IRuleLocator,
  sync: CodeSyncService
): void {
  const openAt = (document: vscode.TextDocument, offset: number): void => {
    const syntax = syntaxFromLanguageId(document.languageId);
    if (!syntax) {
      void vscode.window.showInformationMessage('CSS Flex: open a CSS, SCSS or LESS file first.');
      return;
    }
    const rule = locator.locateFlexRule(document.getText(), offset, syntax);
    if (!rule) {
      void vscode.window.showInformationMessage('CSS Flex: the cursor is not inside a Flexbox rule.');
      return;
    }
    FlexWebviewPanel.createOrShow(context.extensionUri, locator, sync, document, syntax, rule);
  };

  context.subscriptions.push(
    vscode.commands.registerCommand(COMMAND_OPEN, () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        void vscode.window.showInformationMessage('CSS Flex: open a CSS, SCSS or LESS file first.');
        return;
      }
      openAt(editor.document, editor.document.offsetAt(editor.selection.active));
    }),
    vscode.commands.registerCommand(COMMAND_OPEN_AT, async (uri: vscode.Uri, offset: number) => {
      openAt(await vscode.workspace.openTextDocument(uri), offset);
    })
  );
}

/** Keeps the context key that controls the editor context menu entry up to date. */
export function registerContextKeyUpdater(context: vscode.ExtensionContext, locator: IRuleLocator): void {
  let timer: NodeJS.Timeout | undefined;

  const update = (editor: vscode.TextEditor | undefined): void => {
    const syntax = editor && syntaxFromLanguageId(editor.document.languageId);
    if (!editor || !syntax) {
      void vscode.commands.executeCommand('setContext', CONTEXT_IN_FLEX_RULE, false);
      return;
    }
    const offset = editor.document.offsetAt(editor.selection.active);
    const found = locator.locateFlexRule(editor.document.getText(), offset, syntax) !== undefined;
    void vscode.commands.executeCommand('setContext', CONTEXT_IN_FLEX_RULE, found);
  };

  const schedule = (editor: vscode.TextEditor | undefined): void => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => update(editor), 150);
  };

  context.subscriptions.push(
    vscode.window.onDidChangeTextEditorSelection((e) => schedule(e.textEditor)),
    vscode.window.onDidChangeActiveTextEditor((e) => schedule(e)),
    { dispose: () => timer && clearTimeout(timer) }
  );
  schedule(vscode.window.activeTextEditor);
}
