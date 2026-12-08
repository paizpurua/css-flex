import * as vscode from 'vscode';
import { StyleSyntax } from '../parsing/types';
import { PlannedEdit } from './EditPlanner';
import { TextDocumentPort } from './CodeSyncService';

export class VscodeDocumentPort implements TextDocumentPort {
  constructor(
    private readonly document: vscode.TextDocument,
    readonly syntax: StyleSyntax
  ) {}

  getText(): string {
    return this.document.getText();
  }

  async applyEdits(edits: readonly PlannedEdit[]): Promise<boolean> {
    const workspaceEdit = new vscode.WorkspaceEdit();
    for (const e of edits) {
      const range = new vscode.Range(this.document.positionAt(e.start), this.document.positionAt(e.end));
      workspaceEdit.replace(this.document.uri, range, e.newText);
    }
    // A single WorkspaceEdit is a single undo step.
    return vscode.workspace.applyEdit(workspaceEdit);
  }
}
