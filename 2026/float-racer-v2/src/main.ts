import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';
import { GameApp } from './game/GameApp';
import { App } from './ui/App';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
const uiRoot = document.getElementById('ui-root') as HTMLElement | null;
const curtainMount = document.getElementById('startup-curtain-root') as HTMLElement | null;

if (!canvas || !uiRoot || !curtainMount) {
  throw new Error('Missing #game-canvas, #ui-root, or #startup-curtain-root mount elements');
}

const app = new GameApp(canvas, uiRoot, curtainMount);
createRoot(uiRoot).render(createElement(App, { bridge: app.uiBridge }));
