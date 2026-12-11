import {
  FrameBufferRenderer,
  FamiCommander,
  COLOR,
  type MenuItem,
  type UiState,
} from '../../lib';
import { BasePlaygroundPage } from './page-interface';

interface ItemData {
  id: string;
  name: string;
  desc: string;
  kind: 'heal_hp' | 'heal_mp' | 'cure' | 'equip';
  power: number;
}

interface Character {
  id: string;
  name: string;
  lv: number;
  hp: UiState<number>;
  maxHp: number;
  mp: UiState<number>;
  maxMp: number;
  atk: number;
  def: number;
  spd: number;
  weapon: string;
  armor: string;
  items: UiState<ItemData[]>;
}

const ITEM_CATALOG: Record<string, ItemData> = {
  herb: { id: 'herb', name: 'やくそう', desc: 'HPを 30 かいふくする くすり。', kind: 'heal_hp', power: 30 },
  antidote: { id: 'antidote', name: 'どくけしそう', desc: 'からだの どくを けしさる。', kind: 'cure', power: 0 },
  holyWater: { id: 'holyWater', name: 'まほうのせいすい', desc: 'MPを 15 かいふくする せいすい。', kind: 'heal_mp', power: 15 },
  ironSword: { id: 'ironSword', name: 'てつのつるぎ', desc: 'よくきたえられた てつの けん。', kind: 'equip', power: 12 },
  leatherShield: { id: 'leatherShield', name: 'かわのたて', desc: 'かるくて あつかいやすい たて。', kind: 'equip', power: 6 },
};

/**
 * レトロRPG風メニュー操作＆画面遷移デモ（動的レイヤー＋宣言的バインディング版）
 */
export class RpgDemoPage extends BasePlaygroundPage {
  private party: Character[] = [];

  private initPartyData(): void {
    this.party = [
      {
        id: 'hero',
        name: 'ゆうしゃ',
        lv: 12,
        hp: this.commander.state(85),
        maxHp: 120,
        mp: this.commander.state(14),
        maxMp: 24,
        atk: 42,
        def: 35,
        spd: 28,
        weapon: 'てつのつるぎ',
        armor: 'くさりかたびら',
        items: this.commander.state([
          { ...ITEM_CATALOG.herb },
          { ...ITEM_CATALOG.antidote },
          { ...ITEM_CATALOG.ironSword },
        ]),
      },
      {
        id: 'warrior',
        name: 'せんし',
        lv: 11,
        hp: this.commander.state(110),
        maxHp: 150,
        mp: this.commander.state(0),
        maxMp: 0,
        atk: 54,
        def: 46,
        spd: 16,
        weapon: 'おおきなオノ',
        armor: 'てつのよろい',
        items: this.commander.state([{ ...ITEM_CATALOG.herb }, { ...ITEM_CATALOG.leatherShield }]),
      },
      {
        id: 'mage',
        name: 'まほう',
        lv: 10,
        hp: this.commander.state(52),
        maxHp: 80,
        mp: this.commander.state(18),
        maxMp: 38,
        atk: 18,
        def: 22,
        spd: 34,
        weapon: 'ほのおのつえ',
        armor: 'みかわしのふく',
        items: this.commander.state([{ ...ITEM_CATALOG.holyWater }, { ...ITEM_CATALOG.herb }]),
      },
    ];
  }

  mount(renderer: FrameBufferRenderer): void {
    this.commander = new FamiCommander(renderer, {
      font: {
        halfWidthFont: "bold 14px 'Courier New', monospace",
        fullWidthFont: "bold 13px 'MS Gothic', 'Hiragino Sans', monospace",
      },
      screenBgColor: COLOR.BLACK,
      frameDefaultBgColor: COLOR.BLACK,
      defaultFgColor: COLOR.WHITE,
    });

    this.initPartyData();

    const partyText = (idx: number) => () => {
      const c = this.party[idx];
      const hpStr = String(c.hp()).padStart(3, ' ');
      const mpStr = String(c.mp()).padStart(2, ' ');
      return `${c.name}\nH${hpStr} M${mpStr}`;
    };

    const partyColor = (idx: number) => () => {
      const c = this.party[idx];
      const hp = c.hp();
      if (hp <= c.maxHp * 0.35) return COLOR.BRIGHT_RED;
      if (hp < c.maxHp) return COLOR.YELLOW;
      return COLOR.WHITE;
    };

    // ベース画面（常設UIのみをマウント。フラグ管理不要）
    this.commander.mount([
      // 1. 上段: パーティ簡易ステータス枠
      {
        type: 'frame', x: 1, y: 1, width: 30, height: 6, style: 'double',
        children: [
          { type: 'text', x: 1, y: 1, maxWidth: 9, text: partyText(0), color: partyColor(0) },
          { type: 'text', x: 10, y: 1, maxWidth: 9, text: partyText(1), color: partyColor(1) },
          { type: 'text', x: 19, y: 1, maxWidth: 9, text: partyText(2), color: partyColor(2) },
        ],
      },
      // 2. 左中段: メインコマンド枠
      {
        type: 'frame', x: 1, y: 8, width: 11, height: 12, style: 'rounded',
        children: [
          {
            type: 'menu', x: 1, y: 1,
            items: [
              {
                id: 'talk', label: 'はなす',
                onSelect: () =>
                  this.showMessage('せんし「このさきの どうくつには\nきをつけろよ！」', COLOR.BRIGHT_GREEN),
              },
              { id: 'status', label: 'つよさ', onSelect: () => this.openCharSelect('status') },
              { id: 'item', label: 'どうぐ', onSelect: () => this.openCharSelect('item') },
              { id: 'equip', label: 'そうび', onSelect: () => this.openCharSelect('equip') },
              {
                id: 'rest', label: 'ぜんかい',
                onSelect: () => {
                  for (const c of this.party) {
                    c.hp.set(c.maxHp);
                    c.mp.set(c.maxMp);
                  }
                  this.showMessage('パーティ ぜんいんの HPとMPが\nかんぜんに かいふくした！', COLOR.SKY_BLUE);
                },
              },
            ],
            options: { columns: 1, columnWidth: 9, rowSpacing: 2 },
          },
        ],
      },
      // 3. 下段: ガイドメッセージ枠
      {
        type: 'frame', x: 1, y: 21, width: 30, height: 8, style: 'rounded',
        children: [
          {
            type: 'text', x: 2, y: 1, maxWidth: 26, maxHeight: 6, lineHeight: 2,
            text: 'コマンドを えらんでください。\n（矢印/Enter/マウスで操作）',
            color: COLOR.WHITE,
          },
        ],
      },
    ]);

    this.commander.clearScreen(COLOR.BLACK);
  }

  /**
   * キャラクター選択レイヤーを開く
   */
  private openCharSelect(purpose: 'status' | 'item' | 'equip'): void {
    const layer = this.commander.pushLayer({
      type: 'frame', x: 13, y: 8, width: 15, height: 11, style: 'rounded',
      children: [
        {
          type: 'menu', x: 1, y: 1,
          items: [
            ...this.party.map((c) => ({
              id: c.id, label: c.name,
              onSelect: () => {
                if (purpose === 'status') {
                  this.openStatusView(c);
                } else if (purpose === 'item') {
                  this.openItemList(c);
                } else {
                  this.showMessage(`${c.name}の そうび:\nぶき:${c.weapon} / よろい:${c.armor}`);
                }
              },
            })),
            { id: 'back', label: 'もどる', onSelect: () => layer.close() },
          ],
          options: { columns: 1, columnWidth: 13, rowSpacing: 2 },
        },
      ],
    });
  }

  /**
   * ステータス詳細レイヤーを開く（下のキャラ選択を隠して表示）
   */
  private openStatusView(c: Character): void {
    const layer = this.commander.pushLayer(
      {
        type: 'frame', x: 13, y: 8, width: 18, height: 12, style: 'square',
        onClick: () => layer.close(),
        children: [
          {
            type: 'text', x: 2, y: 1, maxWidth: 15, maxHeight: 10, lineHeight: 2,
            text: () =>
              [
                `${c.name}  LV${c.lv}`,
                `HP ${c.hp()}/${c.maxHp}  MP ${c.mp()}/${c.maxMp}`,
                `こうげき ${c.atk}  しゅび ${c.def}`,
                `ぶき: ${c.weapon}`,
                `よろい: ${c.armor}`,
              ].join('\n'),
          },
        ],
      },
      { hideUnderlying: true }
    );
  }

  /**
   * アイテム一覧レイヤーを開く（下のキャラ選択を隠して表示）
   */
  private openItemList(c: Character): void {
    const layer = this.commander.pushLayer(
      {
        type: 'frame', x: 13, y: 8, width: 18, height: 12, style: 'rounded',
        children: [
          {
            type: 'menu', x: 1, y: 1,
            items: (): MenuItem[] => {
              const list: MenuItem[] = c.items().map((item, idx) => ({
                id: `${item.id}_${idx}`, label: item.name,
                onSelect: () => this.openItemCommand(c, idx),
              }));
              if (list.length === 0) {
                list.push({ id: 'empty', label: '（なにもない）', disabled: true });
              }
              list.push({ id: 'back', label: 'もどる', onSelect: () => layer.close() });
              return list;
            },
            options: { columns: 1, columnWidth: 16, rowSpacing: 2 },
          },
        ],
      },
      { hideUnderlying: true }
    );
  }

  /**
   * アイテムサブコマンドのポップアップレイヤーを開く
   */
  private openItemCommand(c: Character, itemIndex: number): void {
    const item = c.items()[itemIndex];
    if (!item) return;

    const cmdLayer = this.commander.pushLayer({
      type: 'frame', x: 20, y: 8, width: 11, height: 12, style: 'double',
      children: [
        {
          type: 'menu', x: 1, y: 1,
          items: [
            {
              id: 'use', label: 'つかう',
              onSelect: () => {
                cmdLayer.close();
                this.executeUseItem(c, itemIndex);
              },
            },
            {
              id: 'give', label: 'わたす',
              onSelect: () => this.openTransferTarget(c, itemIndex, cmdLayer.close),
            },
            {
              id: 'drop', label: 'すてる',
              onSelect: () => {
                const dropped = c.items()[itemIndex];
                c.items.update((list) => list.filter((_, i) => i !== itemIndex));
                cmdLayer.close();
                this.showMessage(`${c.name}は ${dropped.name}を すてた。`, COLOR.LIGHT_GRAY);
              },
            },
            {
              id: 'look', label: 'しらべる',
              onSelect: () => {
                cmdLayer.close();
                this.showMessage(`${item.name}:\n${item.desc}`);
              },
            },
            { id: 'back', label: 'もどる', onSelect: () => cmdLayer.close() },
          ],
          options: { columns: 1, columnWidth: 9, rowSpacing: 2 },
        },
      ],
    });
  }

  /**
   * 受け渡し先キャラクター選択レイヤーを開く
   */
  private openTransferTarget(fromChar: Character, itemIndex: number, closeParentCmd: () => void): void {
    const targetLayer = this.commander.pushLayer({
      type: 'frame', x: 15, y: 10, width: 15, height: 10, style: 'square',
      children: [
        {
          type: 'menu', x: 1, y: 1,
          items: [
            ...this.party
              .filter((toChar) => toChar !== fromChar)
              .map((toChar) => ({
                id: toChar.id, label: toChar.name,
                onSelect: () => {
                  const movedItem = fromChar.items()[itemIndex];
                  fromChar.items.update((list) => list.filter((_, i) => i !== itemIndex));
                  toChar.items.update((list) => [...list, movedItem]);
                  closeParentCmd();
                  this.showMessage(
                    `${fromChar.name}は ${toChar.name}に\n${movedItem.name}を わたした！`,
                    COLOR.BRIGHT_GREEN
                  );
                },
              })),
            { id: 'back', label: 'もどる', onSelect: () => targetLayer.close() },
          ],
          options: { columns: 1, columnWidth: 13, rowSpacing: 2 },
        },
      ],
    });
  }

  /**
   * 結果メッセージレイヤーを最前面に開く
   */
  private showMessage(text: string, color = COLOR.YELLOW): void {
    const msgLayer = this.commander.pushLayer({
      type: 'frame', x: 1, y: 21, width: 30, height: 8, style: 'rounded',
      onClick: () => msgLayer.close(),
      children: [
        {
          type: 'text', x: 2, y: 1, maxWidth: 26, maxHeight: 6, lineHeight: 2,
          text: `${text} ▼`,
          color: color,
        },
      ],
    });
  }

  private executeUseItem(c: Character, itemIndex: number): void {
    const item = c.items()[itemIndex];
    if (!item) return;

    const removeItem = () => {
      c.items.update((list) => list.filter((_, i) => i !== itemIndex));
    };

    if (item.kind === 'heal_hp') {
      if (c.hp() >= c.maxHp) {
        this.showMessage(`${c.name}の HPは すでにまんたんだ！`);
        return;
      }
      const before = c.hp();
      c.hp.update((v) => Math.min(c.maxHp, v + item.power));
      removeItem();
      this.showMessage(
        `${c.name}は ${item.name}を つかった！\nHPが ${c.hp() - before} かいふくした！`,
        COLOR.BRIGHT_GREEN
      );
    } else if (item.kind === 'heal_mp') {
      if (c.maxMp === 0) {
        this.showMessage(`${c.name}には こうかが なかった！`);
        return;
      }
      const before = c.mp();
      c.mp.update((v) => Math.min(c.maxMp, v + item.power));
      removeItem();
      this.showMessage(
        `${c.name}は ${item.name}を つかった！\nMPが ${c.mp() - before} かいふくした！`,
        COLOR.SKY_BLUE
      );
    } else if (item.kind === 'cure') {
      removeItem();
      this.showMessage(
        `${c.name}は ${item.name}を つかった！\nからだの どくが きれいに きえた！`,
        COLOR.BRIGHT_GREEN
      );
    } else {
      this.showMessage(`${item.name}を かまえてみた。\n（ここでは そうびできない）`);
    }
  }
}
