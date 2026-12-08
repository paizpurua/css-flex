import * as vscode from 'vscode';
import { COMMAND_OPEN_AT } from '../commands/registerCommands';
import { isFlexRule } from '../parsing/RuleLocator';
import { IRuleLocator, syntaxFromLanguageId } from '../parsing/types';
import { summarizeFlexRule } from './flexSummary';

export const CODE_LENS_SETTING = 'cssFlex.codeLens.enabled';

export const STYLE_SELECTOR: vscode.DocumentSelector = [
  { language: 'css' },
  { language: 'scss' },
  { language: 'less' },
];

/** One lens above every Flexbox rule, showing its main container values. */
export class FlexCodeLensProvider implements vscode.CodeLensProvider {
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChangeCodeLenses = this.changed.event;

  constructor(private readonly locator: IRuleLocator) {}

  /** Called when the setting changes so that VS Code asks for the lenses again. */
  refresh(): void {
    this.changed.fire();
  }

  provideCodeLenses(document: vscode.TextDocument): vscode.CodeLens[] {
    const syntax = syntaxFromLanguageId(document.languageId);
    if (!syntax || !vscode.workspace.getConfiguration().get<boolean>(CODE_LENS_SETTING, true)) return [];
    return this.locator
      .listRules(document.getText(), syntax)
      .filter((rule) => rule.kind === 'rule' && isFlexRule(rule))
      .map((rule) => {
        const position = document.positionAt(rule.range.start);
        return new vscode.CodeLens(new vscode.Range(position, position), {
          title: `$(layout) Flexbox editor · ${summarizeFlexRule(rule)}`,
          tooltip: `Open the Flexbox visual editor for ${rule.fullSelector}`,
          command: COMMAND_OPEN_AT,
          arguments: [document.uri, rule.bodyRange.start],
        });
      });
  }
}

/** Lightbulb entry while the cursor is inside a Flexbox rule. */
export class FlexCodeActionProvider implements vscode.CodeActionProvider {
  static readonly providedCodeActionKinds = [vscode.CodeActionKind.Refactor];

  constructor(private readonly locator: IRuleLocator) {}

  provideCodeActions(document: vscode.TextDocument, range: vscode.Range): vscode.CodeAction[] {
    const syntax = syntaxFromLanguageId(document.languageId);
    if (!syntax) return [];
    const rule = this.locator.locateFlexRule(document.getText(), document.offsetAt(range.start), syntax);
    if (!rule) return [];
    const action = new vscode.CodeAction(
      `Open Flexbox visual editor for ${rule.fullSelector}`,
      vscode.CodeActionKind.Refactor
    );
    action.command = {
      command: COMMAND_OPEN_AT,
      title: 'Open Flexbox visual editor',
      arguments: [document.uri, rule.bodyRange.start],
    };
    return [action];
  }
}
