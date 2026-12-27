import { SG } from '../src/index';

describe('SGNode with function and variable instantiation', () => {
  function sampleFunc(a: number, b: string): boolean {
    return true;
  }
  const sampleVar = 42;

  test('instantiateFunction and instantiateVariable return NodeClass objects', () => {
    const fnClass = SG.instantiateFunction(sampleFunc);
    const varClass = SG.instantiateVariable(sampleVar);
    expect(fnClass).toBeDefined();
    expect(varClass).toBeDefined();
  });

  test('SGNode preserves params property', () => {
    const paramA = new SG.NodeProperty<number>('引数A');
    const paramB = new SG.NodeProperty<string>('引数B');
    const node = SG.node('関数ノード', {
      left: 100,
      top: 200,
      class: SG.instantiateFunction(sampleFunc),
      params: {
        a: paramA,
        b: paramB,
      },
    });

    expect(node.label).toBe('関数ノード');
    expect(node.location).toEqual([100, 200]);
    expect(node.params.a).toBe(paramA);
    expect(node.params.b).toBe(paramB);
  });

  test('SGNode with instantiateVariable', () => {
    const node = SG.node('変数ノード', {
      left: 50,
      top: 50,
      class: SG.instantiateVariable(sampleVar),
    });

    expect(node.label).toBe('変数ノード');
    expect(node.location).toEqual([50, 50]);
  });
});

describe('SGNode with instantiate and instantiateStatic', () => {
  class SampleClass {
    instanceProp: string = 'inst';
    instanceMethod(): void {}

    static staticProp: number = 42;
    static staticMethod(): boolean {
      return true;
    }
  }

  test('instantiate returns object with both instance and static properties', () => {
    const combined = SG.instantiate(SampleClass);
    expect(combined).toBeDefined();

    // SG.node 経由で型安全にプロパティアクセス・showProperties が指定できること
    const node = SG.node('CombinedNode', {
      left: 100,
      top: 100,
      class: combined,
      showProperties: ['instanceProp', 'staticProp', 'instanceMethod', 'staticMethod'],
    });

    expect(node.label).toBe('CombinedNode');
    expect(node.properties).toBe(combined);
  });

  test('instantiateStatic returns object with static properties only', () => {
    const staticOnly = SG.instantiateStatic(SampleClass);
    expect(staticOnly).toBeDefined();

    const node = SG.node('StaticNode', {
      left: 200,
      top: 200,
      class: staticOnly,
      showProperties: ['staticProp', 'staticMethod'],
    });

    expect(node.label).toBe('StaticNode');
    expect(node.properties).toBe(staticOnly);
  });

  test('showProperties disallows non-existent property names with compile error', () => {
    const combined = SG.instantiate(SampleClass);
    SG.node('ValidNode', {
      left: 0,
      top: 0,
      class: combined,
      // @ts-expect-error 存在しないプロパティ名はコンパイルエラーになるべき
      showProperties: ['nonExistentProperty'],
    });
  });

  test('propertyConfig allows specifying label and description with type safety', () => {
    const combined = SG.instantiate(SampleClass);
    const node = SG.node('ConfigNode', {
      left: 10,
      top: 20,
      class: combined,
      propertyConfig: {
        instanceProp: {
          label: 'インスタンスプロパティ',
          description: 'プロパティの説明文',
          width: 200,
          height: 30,
        },
        staticProp: {
          label: '静的プロパティ',
        },
      },
    });

    expect(node).toBeDefined();

    SG.node('InvalidConfigNode', {
      left: 0,
      top: 0,
      class: combined,
      propertyConfig: {
        // @ts-expect-error 存在しないプロパティ名はコンパイルエラーになるべき
        unknownProp: {
          label: '不正なプロパティ',
        },
      },
    });
  });
});

