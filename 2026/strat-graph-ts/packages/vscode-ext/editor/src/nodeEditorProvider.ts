import * as vscode from 'vscode';
import * as crypto from 'crypto';
import { parseStratGraphDocument, updateNodeLabelText, updateNodePositionText, updateNodeRectText, updateGroupRectText, updateNodePropertyLabelText, updateNodePropertyDescriptionText, addImportText, addNodePropertyText, removeNodePropertyText, addLinkText, removeLinkText, reconnectLinkText } from './astGraphDocument';

function getNonce(): string {
  return crypto.randomBytes(16).toString('base64');
}

export class NodeEditorProvider implements vscode.CustomTextEditorProvider {
  public static readonly viewType = 'stratGraphTs.nodeEditor';

  public static register(context: vscode.ExtensionContext): vscode.Disposable {
    const provider = new NodeEditorProvider(context);
    return vscode.window.registerCustomEditorProvider(NodeEditorProvider.viewType, provider);
  }

  constructor(private readonly context: vscode.ExtensionContext) {}

  public async resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
    _token: vscode.CancellationToken
  ): Promise<void> {
    webviewPanel.webview.options = { enableScripts: true };
    const colorMode = vscode.workspace.getConfiguration('stratGraphTs').get<string>('colorMode', 'dark');
    webviewPanel.webview.html = this.getWebviewContent(webviewPanel.webview, this.context.extensionUri, colorMode);

    const updateWebview = () => {
      try {
        const parseResult = parseStratGraphDocument(document.getText(), document.fileName);
        webviewPanel.webview.postMessage({
          type: 'update',
          graphData: parseResult.graphData,
          errors: parseResult.errors,
          status: `nodes=${parseResult.graphData.nodes.length}, links=${parseResult.graphData.links.length}`,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        webviewPanel.webview.postMessage({
          type: 'error',
          message,
          errors: [{ message }],
        });
      }
    };

    const messageSubscription = webviewPanel.webview.onDidReceiveMessage(async (message) => {
      if (!message || typeof message !== 'object') {
        return;
      }

      if (message.type === 'saveColorMode') {
        const mode = typeof message.colorMode === 'string' && message.colorMode === 'light' ? 'light' : 'dark';
        await vscode.workspace.getConfiguration('stratGraphTs').update('colorMode', mode, vscode.ConfigurationTarget.Global);
        return;
      }

      if (message.type === 'ready') {
        updateWebview();
        return;
      }

      if (message.type === 'reloadImports') {
        updateWebview();
        return;
      }

      if (message.type === 'updateNodeLabel') {
        const id = typeof message.id === 'string' ? message.id : '';
        const label = typeof message.label === 'string' ? message.label : '';
        if (!id) {
          return;
        }
        await this.updateNodeLabel(document, id, label);
      }

      if (message.type === 'updateNodePosition') {
        const id = typeof message.id === 'string' ? message.id : '';
        const x = Number(message.x);
        const y = Number(message.y);
        if (!id || !Number.isFinite(x) || !Number.isFinite(y)) {
          return;
        }
        await this.updateNodePosition(document, id, Math.round(x), Math.round(y));
        return;
      }

      if (message.type === 'updateNodeRect') {
        const id = typeof message.id === 'string' ? message.id : '';
        const x = Number(message.x);
        const y = Number(message.y);
        const width = message.width !== undefined ? Number(message.width) : undefined;
        const height = message.height !== undefined ? Number(message.height) : undefined;
        if (!id || !Number.isFinite(x) || !Number.isFinite(y)) {
          return;
        }
        await this.updateNodeRect(
          document,
          id,
          Math.round(x),
          Math.round(y),
          width !== undefined && Number.isFinite(width) ? Math.round(width) : undefined,
          height !== undefined && Number.isFinite(height) ? Math.round(height) : undefined
        );
        return;
      }

      if (message.type === 'updateGroupRect') {
        const id = typeof message.id === 'string' ? message.id : '';
        const x = Number(message.x);
        const y = Number(message.y);
        const width = Number(message.width);
        const height = Number(message.height);
        if (!id || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(width) || !Number.isFinite(height)) {
          return;
        }
        await this.updateGroupRect(document, id, Math.round(x), Math.round(y), Math.round(width), Math.round(height));
        return;
      }

      if (message.type === 'updatePropertyLabel') {
        const id = typeof message.id === 'string' ? message.id : '';
        const propertyName = typeof message.propertyName === 'string' ? message.propertyName : '';
        const label = typeof message.label === 'string' ? message.label : '';
        if (!id || !propertyName) {
          return;
        }
        await this.updatePropertyLabel(document, id, propertyName, label);
        return;
      }

      if (message.type === 'updatePropertyDescription') {
        const id = typeof message.id === 'string' ? message.id : '';
        const propertyName = typeof message.propertyName === 'string' ? message.propertyName : '';
        const description = typeof message.description === 'string' ? message.description : '';
        if (!id || !propertyName) {
          return;
        }
        await this.updatePropertyDescription(document, id, propertyName, description);
        return;
      }

      if (message.type === 'addProperty') {
        const id = typeof message.id === 'string' ? message.id : '';
        const propertyName = typeof message.propertyName === 'string' ? message.propertyName : '';
        const label = typeof message.label === 'string' ? message.label : '';
        const description = typeof message.description === 'string' ? message.description : '';
        const width = Number(message.width);
        const height = Number(message.height);
        if (!id || !propertyName) {
          return;
        }
        await this.addProperty(document, id, propertyName, label || propertyName, description, Number.isFinite(width) ? width : 160, Number.isFinite(height) ? height : 24);
        return;
      }

      if (message.type === 'removeProperty') {
        const id = typeof message.id === 'string' ? message.id : '';
        const propertyName = typeof message.propertyName === 'string' ? message.propertyName : '';
        if (!id || !propertyName) {
          return;
        }
        await this.removeProperty(document, id, propertyName);
        return;
      }

      if (message.type === 'addLink') {
        const fromNode = typeof message.fromNode === 'string' ? message.fromNode : '';
        const fromProperty = typeof message.fromProperty === 'string' ? message.fromProperty : '';
        const toNode = typeof message.toNode === 'string' ? message.toNode : '';
        const toProperty = typeof message.toProperty === 'string' ? message.toProperty : '';
        const fromAccessor = typeof message.fromAccessor === 'string' ? message.fromAccessor : undefined;
        const toAccessor = typeof message.toAccessor === 'string' ? message.toAccessor : undefined;
        if (!fromNode || !fromProperty || !toNode || !toProperty) {
          return;
        }
        await this.addLink(document, fromNode, fromProperty, toNode, toProperty, fromAccessor, toAccessor);
        return;
      }

      if (message.type === 'removeLink') {
        const fromNode = typeof message.fromNode === 'string' ? message.fromNode : '';
        const fromProperty = typeof message.fromProperty === 'string' ? message.fromProperty : '';
        const toNode = typeof message.toNode === 'string' ? message.toNode : '';
        const toProperty = typeof message.toProperty === 'string' ? message.toProperty : '';
        if (!fromNode || !fromProperty || !toNode || !toProperty) {
          return;
        }
        await this.removeLink(document, fromNode, fromProperty, toNode, toProperty);
        return;
      }

      if (message.type === 'reconnectLink') {
        const oldFromNode = typeof message.oldFromNode === 'string' ? message.oldFromNode : '';
        const oldFromProperty = typeof message.oldFromProperty === 'string' ? message.oldFromProperty : '';
        const oldToNode = typeof message.oldToNode === 'string' ? message.oldToNode : '';
        const oldToProperty = typeof message.oldToProperty === 'string' ? message.oldToProperty : '';
        const newFromNode = typeof message.newFromNode === 'string' ? message.newFromNode : '';
        const newFromProperty = typeof message.newFromProperty === 'string' ? message.newFromProperty : '';
        const newToNode = typeof message.newToNode === 'string' ? message.newToNode : '';
        const newToProperty = typeof message.newToProperty === 'string' ? message.newToProperty : '';
        const newFromAccessor = typeof message.newFromAccessor === 'string' ? message.newFromAccessor : undefined;
        const newToAccessor = typeof message.newToAccessor === 'string' ? message.newToAccessor : undefined;
        if (!oldFromNode || !oldFromProperty || !oldToNode || !oldToProperty ||
            !newFromNode || !newFromProperty || !newToNode || !newToProperty) {
          return;
        }
        await this.reconnectLink(document, oldFromNode, oldFromProperty, oldToNode, oldToProperty,
          newFromNode, newFromProperty, newToNode, newToProperty, newFromAccessor, newToAccessor);
        return;
      }

      if (message.type === 'addImport') {
        const symbol = typeof message.symbol === 'string' ? message.symbol : '';
        const modulePath = typeof message.modulePath === 'string' ? message.modulePath : '';
        if (!symbol || !modulePath) {
          return;
        }
        await this.addImport(document, symbol, modulePath);
        return;
      }
    });

    const changeSubscription = vscode.workspace.onDidChangeTextDocument((e) => {
      if (e.document.uri.toString() === document.uri.toString()) {
        updateWebview();
      }
    });

    const viewStateSubscription = webviewPanel.onDidChangeViewState((e) => {
      if (e.webviewPanel.visible) {
        updateWebview();
      }
    });

    webviewPanel.onDidDispose(() => {
      changeSubscription.dispose();
      messageSubscription.dispose();
      viewStateSubscription.dispose();
    });
    updateWebview();
  }

  private async updateNodeLabel(document: vscode.TextDocument, id: string, label: string): Promise<void> {
    const text = document.getText();
    const nextText = updateNodeLabelText(text, id, label);
    if (!nextText) {
      return;
    }
    await this.applyTextReplacement(document, nextText);
  }

  private async updateNodePosition(document: vscode.TextDocument, id: string, x: number, y: number): Promise<void> {
    const text = document.getText();
    const nextText = updateNodePositionText(text, id, x, y);
    if (!nextText) {
      return;
    }
    await this.applyTextReplacement(document, nextText);
  }

  private async updateNodeRect(
    document: vscode.TextDocument,
    id: string,
    x: number,
    y: number,
    width?: number,
    height?: number
  ): Promise<void> {
    const text = document.getText();
    const nextText = updateNodeRectText(text, id, x, y, width, height);
    if (!nextText) {
      return;
    }
    await this.applyTextReplacement(document, nextText);
  }

  private async updateGroupRect(
    document: vscode.TextDocument,
    id: string,
    x: number,
    y: number,
    width: number,
    height: number
  ): Promise<void> {
    const text = document.getText();
    const nextText = updateGroupRectText(text, id, x, y, width, height);
    if (!nextText) {
      return;
    }
    await this.applyTextReplacement(document, nextText);
  }

  private async updatePropertyLabel(
    document: vscode.TextDocument,
    id: string,
    propertyName: string,
    label: string
  ): Promise<void> {
    const text = document.getText();
    const nextText = updateNodePropertyLabelText(text, id, propertyName, label);
    if (!nextText) {
      return;
    }
    await this.applyTextReplacement(document, nextText);
  }

  private async updatePropertyDescription(
    document: vscode.TextDocument,
    id: string,
    propertyName: string,
    description: string
  ): Promise<void> {
    const text = document.getText();
    const nextText = updateNodePropertyDescriptionText(text, id, propertyName, description);
    if (!nextText) {
      return;
    }
    await this.applyTextReplacement(document, nextText);
  }

  private async addImport(document: vscode.TextDocument, symbol: string, modulePath: string): Promise<void> {
    const text = document.getText();
    const nextText = addImportText(text, symbol, modulePath);
    if (nextText === text) {
      return;
    }
    await this.applyTextReplacement(document, nextText);
  }

  private async addProperty(
    document: vscode.TextDocument,
    id: string,
    propertyName: string,
    defaultLabel: string,
    description: string,
    width: number,
    height: number
  ): Promise<void> {
    const text = document.getText();
    const nextText = addNodePropertyText(text, id, propertyName, defaultLabel, description, width, height, document.fileName);
    if (nextText === text) {
      return;
    }
    await this.applyTextReplacement(document, nextText);
  }

  private async removeProperty(document: vscode.TextDocument, id: string, propertyName: string): Promise<void> {
    const text = document.getText();
    const nextText = removeNodePropertyText(text, id, propertyName);
    if (nextText === text) {
      return;
    }
    await this.applyTextReplacement(document, nextText);
  }

  private async addLink(document: vscode.TextDocument, fromNode: string, fromProperty: string, toNode: string, toProperty: string, fromAccessor?: string, toAccessor?: string): Promise<void> {
    const text = document.getText();
    const nextText = addLinkText(text, fromNode, fromProperty, toNode, toProperty, fromAccessor, toAccessor);
    if (nextText === text) {
      return;
    }
    await this.applyTextReplacement(document, nextText);
  }

  private async removeLink(document: vscode.TextDocument, fromNode: string, fromProperty: string, toNode: string, toProperty: string): Promise<void> {
    const text = document.getText();
    const nextText = removeLinkText(text, fromNode, fromProperty, toNode, toProperty);
    if (nextText === text) {
      return;
    }
    await this.applyTextReplacement(document, nextText);
  }

  private async reconnectLink(
    document: vscode.TextDocument,
    oldFromNode: string, oldFromProperty: string, oldToNode: string, oldToProperty: string,
    newFromNode: string, newFromProperty: string, newToNode: string, newToProperty: string,
    newFromAccessor?: string, newToAccessor?: string
  ): Promise<void> {
    const text = document.getText();
    const nextText = reconnectLinkText(text, oldFromNode, oldFromProperty, oldToNode, oldToProperty,
      newFromNode, newFromProperty, newToNode, newToProperty, newFromAccessor, newToAccessor);
    if (nextText === text) {
      return;
    }
    await this.applyTextReplacement(document, nextText);
  }

  private async applyTextReplacement(document: vscode.TextDocument, nextText: string): Promise<void> {
    const edit = new vscode.WorkspaceEdit();
    const fullRange = new vscode.Range(document.positionAt(0), document.positionAt(document.getText().length));
    edit.replace(document.uri, fullRange, nextText);
    await vscode.workspace.applyEdit(edit);
  }

  private getWebviewContent(webview: vscode.Webview, extensionUri: vscode.Uri, colorMode: string = 'dark'): string {
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(extensionUri, 'media', 'nodeEditorLit.bundle.js')
    );
    const safeColorMode = colorMode === 'light' ? 'light' : 'dark';
    const bodyBg = safeColorMode === 'light' ? '#f5f5f5' : '#1e1e1e';
    const bodyFg = safeColorMode === 'light' ? '#333' : '#d4d4d4';
    const nonce = getNonce();

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}' 'unsafe-eval' ${webview.cspSource}; style-src ${webview.cspSource} 'unsafe-inline'; img-src ${webview.cspSource} https: data:; font-src ${webview.cspSource} data:;">
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Strat Graph Node Editor</title>
  <style>
    html, body {
      margin: 0;
      padding: 0;
      overflow: hidden;
      background: ${bodyBg};
      color: ${bodyFg};
      font-family: sans-serif;
    }
  </style>
  <script nonce="${nonce}">window.__stratGraphColorMode = '${safeColorMode}';</script>
</head>
<body>
  <node-editor-app></node-editor-app>
  <script type="module" src="${scriptUri}"></script>
</body>
</html>`;
  }
}
