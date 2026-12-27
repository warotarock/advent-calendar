// ============================================================
// Theme
// ============================================================

export interface ThemeColors {
  layerText: string;
  portBg: string;
  portBgBorder: string;
  portRowSelectedBg: string;
  portCircle: string;
  portCircleSelected: string;
  portDesc: string;
  linkStroke: string;
  linkSelected: string;
  nodeStroke: string;
  nodeStrokeSelected: string;
  nodeLabel: string;
  portLabel: string;
  groupBg: string;
  groupBorder: string;
  groupLabel: string;
}

export function getThemeColors(colorMode: string): ThemeColors {
  if (colorMode === 'light') {
    return {
      layerText: '#555',
      portBg: '#f0f0f0',
      portBgBorder: '#aaa',
      portRowSelectedBg: '#e6f1ff',
      portCircle: '#0070c1',
      portCircleSelected: '#e6a800',
      portDesc: '#666',
      linkStroke: '#888',
      linkSelected: '#e6a800',
      nodeStroke: '#888',
      nodeStrokeSelected: '#e6a800',
      nodeLabel: '#333',
      portLabel: '#0070c1',
      groupBg: 'rgba(0, 0, 0, 0.04)',
      groupBorder: 'rgba(0, 0, 0, 0.15)',
      groupLabel: '#555',
    };
  }
  return {
    layerText: '#aaa',
    portBg: '#23262d',
    portBgBorder: '#5e6168',
    portRowSelectedBg: '#3a3f4b',
    portCircle: '#9cdcfe',
    portCircleSelected: '#f2cc60',
    portDesc: '#bbb',
    linkStroke: '#888',
    linkSelected: '#f2cc60',
    nodeStroke: '#888',
    nodeStrokeSelected: '#f2cc60',
    nodeLabel: '#d4d4d4',
    portLabel: '#9cdcfe',
    groupBg: 'rgba(255, 255, 255, 0.05)',
    groupBorder: 'rgba(255, 255, 255, 0.15)',
    groupLabel: '#aaa',
  };
}

export function getLayerColor(layer: string, colorMode = 'dark'): string {
  if (colorMode === 'light') {
    switch (layer) {
      case 'RequirementIdeal': return '#b8d8f0';
      case 'TechnicalIdeal': return '#b8e8b8';
      case 'Analysis': return '#f0ddb8';
      case 'ActualCode': return '#dbb8f0';
      default: return '#ccc';
    }
  }
  switch (layer) {
    case 'RequirementIdeal': return '#264f78';
    case 'TechnicalIdeal': return '#3a5f3a';
    case 'Analysis': return '#5f4a1e';
    case 'ActualCode': return '#4a1e5f';
    default: return '#444';
  }
}
