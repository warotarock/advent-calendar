import { FamiCommander, COLOR, } from '../../lib/index.js';
const ITEM_CATALOG = {
    herb: { id: 'herb', name: 'やくそう', desc: 'HPを 30 かいふくする くすり。', kind: 'heal_hp', power: 30 },
    antidote: { id: 'antidote', name: 'どくけしそう', desc: 'からだの どくを けしさる。', kind: 'cure', power: 0 },
    holyWater: { id: 'holyWater', name: 'まほうのせいすい', desc: 'MPを 15 かいふくする せいすい。', kind: 'heal_mp', power: 15 },
    ironSword: { id: 'ironSword', name: 'てつのつるぎ', desc: 'よくきたえられた てつの けん。', kind: 'equip', power: 12 },
    leatherShield: { id: 'leatherShield', name: 'かわのたて', desc: 'かるくて あつかいやすい たて。', kind: 'equip', power: 6 },
};
/**
 * レトロRPG風メニュー操作＆画面遷移デモ（動的レイヤー＋宣言的バインディング版）
 */
export class RpgDemoPage {
    constructor() {
        this.party = [];
    }
    initPartyData() {
        this.party = [
            {
                id: 'hero',
                name: 'ゆうしゃ',
                lv: 12,
                hp: 85,
                maxHp: 120,
                mp: 14,
                maxMp: 24,
                atk: 42,
                def: 35,
                spd: 28,
                weapon: 'てつのつるぎ',
                armor: 'くさりかたびら',
                items: [{ ...ITEM_CATALOG.herb }, { ...ITEM_CATALOG.antidote }, { ...ITEM_CATALOG.ironSword }],
            },
            {
                id: 'warrior',
                name: 'せんし',
                lv: 11,
                hp: 110,
                maxHp: 150,
                mp: 0,
                maxMp: 0,
                atk: 54,
                def: 46,
                spd: 16,
                weapon: 'おおきなオノ',
                armor: 'てつのよろい',
                items: [{ ...ITEM_CATALOG.herb }, { ...ITEM_CATALOG.leatherShield }],
            },
            {
                id: 'mage',
                name: 'まほう',
                lv: 10,
                hp: 52,
                maxHp: 80,
                mp: 18,
                maxMp: 38,
                atk: 18,
                def: 22,
                spd: 34,
                weapon: 'ほのおのつえ',
                armor: 'みかわしのふく',
                items: [{ ...ITEM_CATALOG.holyWater }, { ...ITEM_CATALOG.herb }],
            },
        ];
    }
    mount(renderer) {
        this.initPartyData();
        const options = {
            font: {
                halfWidthFont: "bold 14px 'Courier New', monospace",
                fullWidthFont: "bold 13px 'MS Gothic', 'Hiragino Sans', monospace",
            },
            screenBgColor: COLOR.BLACK,
            frameDefaultBgColor: COLOR.BLACK,
            defaultFgColor: COLOR.WHITE,
        };
        this.commander = new FamiCommander(renderer, options);
        const partyText = (idx) => () => {
            const c = this.party[idx];
            const hpStr = String(c.hp).padStart(3, ' ');
            const mpStr = String(c.mp).padStart(2, ' ');
            return `${c.name}\nH${hpStr} M${mpStr}`;
        };
        const partyColor = (idx) => () => {
            const c = this.party[idx];
            if (c.hp <= c.maxHp * 0.35)
                return COLOR.BRIGHT_RED;
            if (c.hp < c.maxHp)
                return COLOR.YELLOW;
            return COLOR.WHITE;
        };
        // ベース画面（常設UIのみをマウント。フラグ管理不要）
        this.commander.mount([
            // 1. 上段: パーティ簡易ステータス枠
            {
                type: 'frame',
                id: 'partyFrame',
                x: 1,
                y: 1,
                w: 30,
                h: 6,
                style: 'double',
                children: [
                    { type: 'text', id: 'partyChar0', x: 1, y: 1, maxWidth: 9, text: partyText(0), fg: partyColor(0) },
                    { type: 'text', id: 'partyChar1', x: 10, y: 1, maxWidth: 9, text: partyText(1), fg: partyColor(1) },
                    { type: 'text', id: 'partyChar2', x: 19, y: 1, maxWidth: 9, text: partyText(2), fg: partyColor(2) },
                ],
            },
            // 2. 左中段: メインコマンド枠
            {
                type: 'frame',
                id: 'mainFrame',
                x: 1,
                y: 8,
                w: 11,
                h: 12,
                style: 'rounded',
                children: [
                    {
                        type: 'menu',
                        id: 'mainMenu',
                        x: 1,
                        y: 1,
                        items: [
                            {
                                id: 'talk',
                                label: 'はなす',
                                onSelect: () => this.showMessage('せんし「このさきの どうくつには\nきをつけろよ！」', COLOR.BRIGHT_GREEN),
                            },
                            { id: 'status', label: 'つよさ', onSelect: () => this.openCharSelect('status') },
                            { id: 'item', label: 'どうぐ', onSelect: () => this.openCharSelect('item') },
                            { id: 'equip', label: 'そうび', onSelect: () => this.openCharSelect('equip') },
                            {
                                id: 'rest',
                                label: 'ぜんかい',
                                onSelect: () => {
                                    for (const c of this.party) {
                                        c.hp = c.maxHp;
                                        c.mp = c.maxMp;
                                    }
                                    this.showMessage('パーティ ぜんいんの HPとMPが\nかんぜんに かいふくした！', COLOR.SKY_BLUE);
                                },
                            },
                        ],
                        options: { columns: 1, columnWidthBlocks: 9, rowSpacingBlocks: 2 },
                    },
                ],
            },
            // 3. 下段: ガイドメッセージ枠
            {
                type: 'frame',
                id: 'guideFrame',
                x: 1,
                y: 21,
                w: 30,
                h: 8,
                style: 'rounded',
                children: [
                    {
                        type: 'text',
                        id: 'guideText',
                        x: 2,
                        y: 1,
                        maxWidth: 26,
                        maxHeight: 6,
                        lineSpacing: 2,
                        text: 'コマンドを えらんでください。\n（矢印/Enter/マウスで操作）',
                        fg: COLOR.WHITE,
                    },
                ],
            },
        ]);
        this.commander.clearScreen(COLOR.BLACK);
        this.commander.update();
    }
    unmount() { }
    update(_dt) { }
    /**
     * キャラクター選択レイヤーを開く
     */
    openCharSelect(purpose) {
        const layer = this.commander.pushLayer({
            type: 'frame',
            id: 'charSelectFrame',
            x: 13,
            y: 8,
            w: 15,
            h: 11,
            style: 'rounded',
            children: [
                {
                    type: 'menu',
                    id: 'charMenu',
                    x: 1,
                    y: 1,
                    items: [
                        ...this.party.map((c) => ({
                            id: c.id,
                            label: c.name,
                            onSelect: () => {
                                if (purpose === 'status') {
                                    this.openStatusView(c);
                                }
                                else if (purpose === 'item') {
                                    this.openItemList(c);
                                }
                                else {
                                    this.showMessage(`${c.name}の そうび:\nぶき:${c.weapon} / よろい:${c.armor}`);
                                }
                            },
                        })),
                        { id: 'back', label: 'もどる', onSelect: () => layer.close() },
                    ],
                    options: { columns: 1, columnWidthBlocks: 13, rowSpacingBlocks: 2 },
                },
            ],
        });
    }
    /**
     * ステータス詳細レイヤーを開く（下のキャラ選択を隠して表示）
     */
    openStatusView(c) {
        const layer = this.commander.pushLayer({
            type: 'frame',
            id: 'statusFrame',
            x: 13,
            y: 8,
            w: 18,
            h: 12,
            style: 'square',
            onClick: () => layer.close(),
            children: [
                {
                    type: 'text',
                    id: 'statusDetailText',
                    x: 2,
                    y: 1,
                    maxWidth: 15,
                    maxHeight: 10,
                    lineSpacing: 2,
                    text: () => [
                        `${c.name}  LV${c.lv}`,
                        `HP ${c.hp}/${c.maxHp}  MP ${c.mp}/${c.maxMp}`,
                        `こうげき ${c.atk}  しゅび ${c.def}`,
                        `ぶき: ${c.weapon}`,
                        `よろい: ${c.armor}`,
                    ].join('\n'),
                },
            ],
        }, { hideUnderlying: true });
    }
    /**
     * アイテム一覧レイヤーを開く（下のキャラ選択を隠して表示）
     */
    openItemList(c) {
        const layer = this.commander.pushLayer({
            type: 'frame',
            id: 'itemFrame',
            x: 13,
            y: 8,
            w: 18,
            h: 12,
            style: 'rounded',
            children: [
                {
                    type: 'menu',
                    id: 'itemMenu',
                    x: 1,
                    y: 1,
                    items: () => {
                        const list = c.items.map((item, idx) => ({
                            id: `${item.id}_${idx}`,
                            label: item.name,
                            onSelect: () => this.openItemCommand(c, idx),
                        }));
                        if (list.length === 0) {
                            list.push({ id: 'empty', label: '（なにもない）', disabled: true });
                        }
                        list.push({ id: 'back', label: 'もどる', onSelect: () => layer.close() });
                        return list;
                    },
                    options: { columns: 1, columnWidthBlocks: 16, rowSpacingBlocks: 2 },
                },
            ],
        }, { hideUnderlying: true });
    }
    /**
     * アイテムサブコマンドのポップアップレイヤーを開く
     */
    openItemCommand(c, itemIndex) {
        const item = c.items[itemIndex];
        if (!item)
            return;
        const cmdLayer = this.commander.pushLayer({
            type: 'frame',
            id: 'itemCmdFrame',
            x: 20,
            y: 8,
            w: 11,
            h: 12,
            style: 'double',
            children: [
                {
                    type: 'menu',
                    id: 'itemCmdMenu',
                    x: 1,
                    y: 1,
                    items: [
                        {
                            id: 'use',
                            label: 'つかう',
                            onSelect: () => {
                                cmdLayer.close();
                                this.executeUseItem(c, itemIndex);
                            },
                        },
                        {
                            id: 'give',
                            label: 'わたす',
                            onSelect: () => this.openTransferTarget(c, itemIndex, cmdLayer.close),
                        },
                        {
                            id: 'drop',
                            label: 'すてる',
                            onSelect: () => {
                                const [dropped] = c.items.splice(itemIndex, 1);
                                cmdLayer.close();
                                this.showMessage(`${c.name}は ${dropped.name}を すてた。`, COLOR.LIGHT_GRAY);
                            },
                        },
                        {
                            id: 'look',
                            label: 'しらべる',
                            onSelect: () => {
                                cmdLayer.close();
                                this.showMessage(`${item.name}:\n${item.desc}`);
                            },
                        },
                        { id: 'back', label: 'もどる', onSelect: () => cmdLayer.close() },
                    ],
                    options: { columns: 1, columnWidthBlocks: 9, rowSpacingBlocks: 2 },
                },
            ],
        });
    }
    /**
     * 受け渡し先キャラクター選択レイヤーを開く
     */
    openTransferTarget(fromChar, itemIndex, closeParentCmd) {
        const targetLayer = this.commander.pushLayer({
            type: 'frame',
            id: 'targetFrame',
            x: 15,
            y: 10,
            w: 15,
            h: 10,
            style: 'square',
            children: [
                {
                    type: 'menu',
                    id: 'targetMenu',
                    x: 1,
                    y: 1,
                    items: [
                        ...this.party
                            .filter((toChar) => toChar !== fromChar)
                            .map((toChar) => ({
                            id: toChar.id,
                            label: toChar.name,
                            onSelect: () => {
                                const [movedItem] = fromChar.items.splice(itemIndex, 1);
                                toChar.items.push(movedItem);
                                closeParentCmd();
                                this.showMessage(`${fromChar.name}は ${toChar.name}に\n${movedItem.name}を わたした！`, COLOR.BRIGHT_GREEN);
                            },
                        })),
                        { id: 'back', label: 'もどる', onSelect: () => targetLayer.close() },
                    ],
                    options: { columns: 1, columnWidthBlocks: 13, rowSpacingBlocks: 2 },
                },
            ],
        });
    }
    /**
     * 結果メッセージレイヤーを最前面に開く
     */
    showMessage(text, color = COLOR.YELLOW) {
        const msgLayer = this.commander.pushLayer({
            type: 'frame',
            id: 'msgPopupFrame',
            x: 1,
            y: 21,
            w: 30,
            h: 8,
            style: 'rounded',
            onClick: () => msgLayer.close(),
            children: [
                {
                    type: 'text',
                    id: 'msgPopupText',
                    x: 2,
                    y: 1,
                    maxWidth: 26,
                    maxHeight: 6,
                    lineSpacing: 2,
                    text: `${text} ▼`,
                    fg: color,
                },
            ],
        });
    }
    executeUseItem(c, itemIndex) {
        const item = c.items[itemIndex];
        if (!item)
            return;
        if (item.kind === 'heal_hp') {
            if (c.hp >= c.maxHp) {
                this.showMessage(`${c.name}の HPは すでにまんたんだ！`);
                return;
            }
            const before = c.hp;
            c.hp = Math.min(c.maxHp, c.hp + item.power);
            c.items.splice(itemIndex, 1);
            this.showMessage(`${c.name}は ${item.name}を つかった！\nHPが ${c.hp - before} かいふくした！`, COLOR.BRIGHT_GREEN);
        }
        else if (item.kind === 'heal_mp') {
            if (c.maxMp === 0) {
                this.showMessage(`${c.name}には こうかが なかった！`);
                return;
            }
            const before = c.mp;
            c.mp = Math.min(c.maxMp, c.mp + item.power);
            c.items.splice(itemIndex, 1);
            this.showMessage(`${c.name}は ${item.name}を つかった！\nMPが ${c.mp - before} かいふくした！`, COLOR.SKY_BLUE);
        }
        else if (item.kind === 'cure') {
            c.items.splice(itemIndex, 1);
            this.showMessage(`${c.name}は ${item.name}を つかった！\nからだの どくが きれいに きえた！`, COLOR.BRIGHT_GREEN);
        }
        else {
            this.showMessage(`${item.name}を かまえてみた。\n（ここでは そうびできない）`);
        }
    }
    onKeyDown(e) {
        this.commander.dispatchKey(e);
    }
    onPointerMove(bx, by) {
        this.commander.dispatchPointerMove(bx, by);
    }
    onPointerDown(bx, by, button) {
        this.commander.dispatchPointerDown(bx, by, button);
    }
}
