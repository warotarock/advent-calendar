import * as vscode from 'vscode';
import { NodeEditorProvider } from './nodeEditorProvider';

export function activate(context: vscode.ExtensionContext): void {
  const provider = NodeEditorProvider.register(context);
  context.subscriptions.push(provider);

  const createTemplateCommand = vscode.commands.registerCommand('stratGraphTs.createInitialGraphFile', async () => {
    const uri = await vscode.window.showSaveDialog({
      filters: { Typescript: ['ts'] },
      defaultUri: vscode.Uri.file(vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? process.cwd()).with({ path: (vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? process.cwd()) + '/MyGraph.ts' }),
    });
    if (!uri) {
      return;
    }
    const template = (await import('./astGraphDocument')).createInitialGraphText();
    const encoder = new TextEncoder();
    await vscode.workspace.fs.writeFile(uri, encoder.encode(template));
    const document = await vscode.workspace.openTextDocument(uri);
    await vscode.window.showTextDocument(document);
    await vscode.commands.executeCommand('vscode.openWith', uri, NodeEditorProvider.viewType);
  });
  context.subscriptions.push(createTemplateCommand);

  const resetCommand = vscode.commands.registerCommand('stratGraphTs.resetCurrentGraphFile', async () => {
    let uri: vscode.Uri | undefined;
    const activeDoc = vscode.window.activeTextEditor?.document;

    if (activeDoc && activeDoc.uri.scheme === 'file' && activeDoc.uri.fsPath.endsWith('.ts')) {
      uri = activeDoc.uri;
    } else {
      const candidates = vscode.workspace.textDocuments
        .filter((doc) => doc.uri.scheme === 'file' && doc.uri.fsPath.endsWith('.ts'))
        .map((doc) => ({ label: doc.uri.fsPath.split(/[\/]/).pop() ?? doc.uri.fsPath, description: doc.uri.fsPath, uri: doc.uri }));
      if (candidates.length === 0) {
        vscode.window.showInformationMessage('No open TypeScript documents found to reset.');
        return;
      }
      const selected = await vscode.window.showQuickPick(candidates, { placeHolder: 'Select a TypeScript file to reset to template' });
      if (!selected) {
        return;
      }
      uri = selected.uri;
    }

    if (!uri) {
      vscode.window.showInformationMessage('No TypeScript file selected.');
      return;
    }

    const template = (await import('./astGraphDocument')).createInitialGraphText();
    const document = await vscode.workspace.openTextDocument(uri);
    const edit = new vscode.WorkspaceEdit();
    const fullRange = new vscode.Range(document.positionAt(0), document.positionAt(document.getText().length));
    edit.replace(uri, fullRange, template);
    await vscode.workspace.applyEdit(edit);
    await document.save();

    await vscode.window.showTextDocument(document, { preview: false });
    await vscode.commands.executeCommand('vscode.openWith', uri, NodeEditorProvider.viewType);
    vscode.window.showInformationMessage('Graph file reset to template.');
  });
  context.subscriptions.push(resetCommand);

  const openCommand = vscode.commands.registerCommand('stratGraphTs.openNodeEditor', async (uri?: vscode.Uri) => {
    const target = uri ?? vscode.window.activeTextEditor?.document.uri;
    if (!target) {
      vscode.window.showInformationMessage('Open a TypeScript file first.');
      return;
    }

    if (!target.fsPath.endsWith('.ts')) {
      vscode.window.showInformationMessage('Node Editor can open only .ts files.');
      return;
    }

    await vscode.commands.executeCommand('vscode.openWith', target, NodeEditorProvider.viewType);
  });
  context.subscriptions.push(openCommand);
}

export function deactivate(): void {
  // cleanup
}
