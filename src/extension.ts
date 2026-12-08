import * as vscode from 'vscode';
import { registerCommands, registerContextKeyUpdater } from './commands/registerCommands';
import { RuleLocator } from './parsing/RuleLocator';
import {
  CODE_LENS_SETTING,
  FlexCodeActionProvider,
  FlexCodeLensProvider,
  STYLE_SELECTOR,
} from './providers/FlexCodeProviders';
import { CodeSyncService } from './sync/CodeSyncService';

export function activate(context: vscode.ExtensionContext): void {
  const locator = new RuleLocator();
  const sync = new CodeSyncService(locator);
  registerCommands(context, locator, sync);
  registerContextKeyUpdater(context, locator);

  const codeLens = new FlexCodeLensProvider(locator);
  context.subscriptions.push(
    vscode.languages.registerCodeLensProvider(STYLE_SELECTOR, codeLens),
    vscode.languages.registerCodeActionsProvider(STYLE_SELECTOR, new FlexCodeActionProvider(locator), {
      providedCodeActionKinds: FlexCodeActionProvider.providedCodeActionKinds,
    }),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration(CODE_LENS_SETTING)) codeLens.refresh();
    })
  );
}

export function deactivate(): void {}
