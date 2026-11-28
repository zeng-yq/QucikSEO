import { describe, it, expect } from 'vitest';
import {
  BALL_SIZE, ballAtPanelCorner, clampRect, defaultPanelRect, offsetRect, panelAtBall, panelSize,
} from '../lib/float-panel/geometry';

const rect = (left: number, top: number, width = 390, height = 640) => ({ left, top, width, height });

describe('panelSize', () => {
  it('大视口用 390×640;小视口两侧各留 22px', () => {
    expect(panelSize(1470, 813)).toEqual({ width: 390, height: 640 });
    expect(panelSize(400, 500)).toEqual({ width: 356, height: 456 });
  });
});

describe('clampRect', () => {
  it('越界坐标收到留有边距的视口内', () => {
    expect(clampRect(rect(-50, -50), { width: 1024, height: 768 })).toEqual(rect(8, 8));
    expect(clampRect(rect(2000, 2000), { width: 1024, height: 768 })).toEqual(rect(626, 120));
  });
  it('视口内坐标不变', () => {
    expect(clampRect(rect(100, 60), { width: 1024, height: 768 })).toEqual(rect(100, 60));
  });
  it('视口比矩形还小时贴左上角而不是负坐标', () => {
    expect(clampRect(rect(500, 500), { width: 300, height: 400 })).toEqual(rect(8, 8));
  });
});

describe('defaultPanelRect', () => {
  it('停在右下角,距边缘 22px', () => {
    expect(defaultPanelRect(1470, 813)).toEqual(rect(1470 - 390 - 22, 813 - 640 - 22));
  });
});

describe('ballAtPanelCorner / panelAtBall', () => {
  it('折叠球贴在面板右上角(折叠按钮所在处)', () => {
    expect(ballAtPanelCorner(rect(100, 200))).toEqual(rect(100 + 390 - BALL_SIZE, 200, BALL_SIZE, BALL_SIZE));
  });
  it('从球展开:面板右上角对齐球右上角', () => {
    const ball = rect(800, 60, BALL_SIZE, BALL_SIZE);
    expect(panelAtBall(ball, 1470, 813)).toEqual(rect(800 + BALL_SIZE - 390, 60));
  });
  it('球停在屏幕底部时,面板收回视口内,右边缘仍与球对齐', () => {
    const ball = rect(1400, 780, BALL_SIZE, BALL_SIZE);
    expect(panelAtBall(ball, 1470, 813)).toEqual(rect(1400 + BALL_SIZE - 390, 813 - 640 - 8));
  });
  it('折叠再展开回到原位', () => {
    const panel = rect(300, 120);
    expect(panelAtBall(ballAtPanelCorner(panel), 1470, 813)).toEqual(panel);
  });
});

describe('offsetRect', () => {
  it('整体平移', () => {
    expect(offsetRect(rect(10, 20), 5, -7)).toEqual(rect(15, 13));
  });
});
