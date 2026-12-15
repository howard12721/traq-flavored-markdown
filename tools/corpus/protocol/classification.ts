/** Append new rules; changing an existing bit or its meaning requires a new version. */
export const classificationVersion = '2'

export const classificationGroups = {
  image: '画像',
  link: 'リンク',
  reference: '参照と入れ子リンク',
  stamp: '色スタンプ',
  math: '数式',
  block: 'ブロック構造',
  html: 'HTMLの表記',
  text: 'テキストの表記',
  error: '処理失敗・出力種別'
} as const

export const classificationDecisionLabels = {
  accepted: '採用済み',
  cosmetic: '表記差',
  review: '未判断'
} as const

type Rule = {
  id: string
  group: keyof typeof classificationGroups
  title: string
  description: string
  decision: keyof typeof classificationDecisionLabels
  reason: string
}

export const classificationRules = [
  {
    id: 'image.linked',
    group: 'image',
    title: 'リンク付き画像の代替表示',
    description:
      '画像を表示しないとき、外側の宛先を保った単一のリンクへ変わる。',
    decision: 'accepted',
    reason: '外側のリンク先を優先する既存の採用方針。'
  },
  {
    id: 'link.policy',
    group: 'link',
    title: '自動リンクの認識・範囲',
    description: '自動リンクに関する仕様変更。',
    decision: 'accepted',
    reason: '既存のリンク仕様変更フィルターと同じ照合を使用。'
  },
  {
    id: 'reference.nested',
    group: 'reference',
    title: '入れ子リンクの解消',
    description: '外側の宛先とラベルを保ちながら、内側のリンク要素を取り除く。',
    decision: 'accepted',
    reason: '外側の宛先を優先する既存の採用方針。'
  },
  {
    id: 'stamp.hex_case',
    group: 'stamp',
    title: '16進色の表記',
    description: '色スタンプ内の 16 進色指定だけが大文字・小文字で異なる。',
    decision: 'review',
    reason: '色の値と表示ラベルの表記を分けて確認する。'
  },
  {
    id: 'stamp.hsl_spaces',
    group: 'stamp',
    title: 'HSLの空白',
    description: '色スタンプ内の HSL 指定でカンマ周囲の空白だけが変わる。',
    decision: 'review',
    reason: '色の値を保った表記変更。'
  },
  {
    id: 'math.diagnostic',
    group: 'math',
    title: '既存エラーの診断表示',
    description: '両側に同数の KaTeX エラーがあり、本文・診断titleが変わる。',
    decision: 'review',
    reason: '診断文に加えて数式入力の違いを含みうるため要確認。'
  },
  {
    id: 'math.regression',
    group: 'math',
    title: '数式エラーの増加',
    description: 'KaTeX エラー要素の数が増える。',
    decision: 'review',
    reason: '数式の認識や入力境界が変化していないか確認する。'
  },
  {
    id: 'math.recovery',
    group: 'math',
    title: '数式エラーの減少',
    description: 'KaTeX エラー要素の数が減る。',
    decision: 'review',
    reason: '描画成功への変化か、数式として認識されなくなったかを確認する。'
  },
  {
    id: 'block.breaks',
    group: 'block',
    title: '改行要素の増減・位置',
    description: 'br 要素を除くと同じ出力になる (テキスト中の改行とは区別)。',
    decision: 'review',
    reason: '実際の表示上の改行が変わるため要確認。'
  },
  {
    id: 'block.paragraph',
    group: 'block',
    title: '段落の包み方',
    description: 'p 要素を除くと同じ出力になる。',
    decision: 'review',
    reason: '段落構造と余白への影響を確認する。'
  },
  {
    id: 'block.quote',
    group: 'block',
    title: '引用の構造',
    description: 'blockquote 要素を除くと同じ出力になる。',
    decision: 'review',
    reason: '引用の範囲が変化している。'
  },
  {
    id: 'block.list',
    group: 'block',
    title: 'リストの構造',
    description:
      'ul・ol・li 要素を除くと同じ出力になる。属性が変わる例は残差として残す。',
    decision: 'review',
    reason: '項目の構造と段落境界を確認する。'
  },
  {
    id: 'block.heading',
    group: 'block',
    title: '見出しの構造',
    description: 'h1〜h6 要素を除くと同じ出力になる。',
    decision: 'review',
    reason: '見出しの認識範囲を確認する。'
  },
  {
    id: 'html.serialization',
    group: 'html',
    title: '属性順序・クラスの空白・引用符・文字参照',
    description:
      'HTML 正規化により一致する表記の変更。href の HTTPS 補完も既存の規則に従う。',
    decision: 'accepted',
    reason: '既存のHTML表記フィルターと同じ正規化を使用。'
  },
  {
    id: 'text.whitespace',
    group: 'text',
    title: '空白・タブ・改行',
    description: '半角空白・タブ・改行・フォームフィードだけが変わる。',
    decision: 'review',
    reason: 'コードや属性値の空白も含みうるため、自動的には採用しない。'
  },
  {
    id: 'text.case',
    group: 'text',
    title: '大文字・小文字',
    description: '文字列の大文字・小文字だけが変わる。',
    decision: 'review',
    reason: '本文やURLの大小は意味を持ちうるため要確認。'
  },
  {
    id: 'error.after',
    group: 'error',
    title: '新実装のみ処理失敗',
    description: '旧実装は出力を返すが、新実装は処理エラーを返す。',
    decision: 'review',
    reason: '新たな処理失敗を確認する。'
  },
  {
    id: 'error.before',
    group: 'error',
    title: '旧実装のみ処理失敗',
    description: '旧実装は処理エラーを返すが、新実装は出力を返す。',
    decision: 'review',
    reason: '処理成功への変化と出力を確認する。'
  },
  {
    id: 'error.changed',
    group: 'error',
    title: 'エラー内容の変化',
    description: '両側が処理エラーで、内容が異なる。',
    decision: 'review',
    reason: '異なる失敗理由を確認する。'
  },
  {
    id: 'error.kind',
    group: 'error',
    title: '出力種別の変化',
    description: 'HTML とプレーンテキストの出力種別が変わる。',
    decision: 'review',
    reason: '比較する出力形式を確認する。'
  },
  {
    id: 'image.inline',
    group: 'image',
    title: 'インライン画像の代替リンク',
    description:
      '!付きの通常リンクから data-is-image を持つ画像用リンクへ変わる。宛先とラベルを保持して照合する。',
    decision: 'review',
    reason: '画像の代替表示とリンク属性の変更を確認する。'
  },
  {
    id: 'image.inline_linked',
    group: 'image',
    title: 'インラインのリンク付き画像',
    description:
      '外側のリンク先を保ったまま画像 alt をラベルにし、画像を表す ! を付けなくなる。',
    decision: 'review',
    reason: '通常表示とは異なるインライン用の代替表示を確認する。'
  },
  {
    id: 'block.numbering',
    group: 'block',
    title: 'インラインのリスト番号',
    description:
      '番号付きリストを含む入力で、コード・リンク以外の表示番号が変わる。',
    decision: 'review',
    reason: '入力の番号と表示上の連番の扱いを確認する。'
  },
  {
    id: 'link.domain',
    group: 'link',
    title: 'ドメインの自動リンク解除',
    description: 'ドメイン風の文字列が新しい認識条件で通常のテキストになる。',
    decision: 'accepted',
    reason: '既存のリンク仕様変更フィルターの対象。'
  },
  {
    id: 'link.email',
    group: 'link',
    title: 'メールアドレスのリンク認識',
    description: '原文・mailto 宛先と照合したメールの自動リンク表現。',
    decision: 'accepted',
    reason: '既存のリンク仕様変更フィルターの対象。'
  },
  {
    id: 'link.angle',
    group: 'link',
    title: '山括弧によるリンク認識',
    description: 'スキームを省略した山括弧内のドメインのリンク表現。',
    decision: 'accepted',
    reason: '既存のリンク仕様変更フィルターの対象。'
  },
  {
    id: 'link.relative',
    group: 'link',
    title: 'HTTPS補完とリソース表示',
    description:
      '// で始まる URL の HTTPS 補完に伴うリンクやリソースラベル・カードの変化。',
    decision: 'accepted',
    reason: '既存のリンク仕様変更フィルターの対象。'
  },
  {
    id: 'link.boundary',
    group: 'link',
    title: 'URLの範囲・装飾との境界',
    description: '原文と宛先を照合した URL 末尾や角括弧・装飾との境界変更。',
    decision: 'accepted',
    reason: '既存のリンク仕様変更フィルターの対象。'
  },
  {
    id: 'link.url',
    group: 'link',
    title: 'スキーム付きURLのリンク認識',
    description: 'HTTP(S)・FTP URL の原文と宛先を照合した自動リンク表現。',
    decision: 'accepted',
    reason: '既存のリンク仕様変更フィルターの対象。'
  },
  {
    id: 'text.inline_spacing',
    group: 'text',
    title: 'インライン本文の空白',
    description:
      'インライン出力の通常テキストにある半角空白・改行だけが変わる。コード・リンク・スタンプ・属性値は保持して照合する。',
    decision: 'review',
    reason: 'ブロックを1行にまとめる際の空白や、本文の空白への影響を確認する。'
  },
  {
    id: 'text.markdown_code',
    group: 'text',
    title: 'プレーンテキストのコード記号',
    description:
      'バッククォートで囲まれたコードが、コードの内容を表示する形に変わる。',
    decision: 'review',
    reason: '通知やプレビューでのコードの見え方を確認する。'
  },
  {
    id: 'text.markdown_emphasis',
    group: 'text',
    title: 'プレーンテキストの装飾記号',
    description: '強調・取り消し線・マークの記号が外れ、本文が残る。',
    decision: 'review',
    reason: '通知やプレビューでの装飾の伝わり方を確認する。'
  },
  {
    id: 'text.markdown_blocks',
    group: 'text',
    title: 'プレーンテキストの引用・箇条書き',
    description: '引用の行頭記号が外れるか、箇条書きの記号が • に変わる。',
    decision: 'review',
    reason: '通知やプレビューで引用やリストの範囲が伝わるかを確認する。'
  },
  {
    id: 'text.markdown_escapes',
    group: 'text',
    title: 'プレーンテキストのエスケープ',
    description:
      'バックスラッシュで保護した記号や文字参照が表示用の文字に変わる。',
    decision: 'review',
    reason: '記号や文字参照が原文の意図どおりに表示されるかを確認する。'
  },
  {
    id: 'reference.inline_label',
    group: 'reference',
    title: 'インラインの引用・添付リンクのラベル',
    description:
      '同じ引用・添付リンクの固定ラベルが Markdown で指定したラベルに戻る。',
    decision: 'review',
    reason: '引用・添付のラベルと周辺の表示を確認する。'
  },
  {
    id: 'link.explicit_scheme',
    group: 'link',
    title: '許可外スキームの明示リンク',
    description:
      'javascript: または file: を宛先とする明示リンクが、ラベルだけの表示に変わる。',
    decision: 'review',
    reason: 'リンクの宛先が表示されなくなる場合の影響を確認する。'
  },
  {
    id: 'text.unicode_whitespace',
    group: 'text',
    title: 'プレーンテキストの全角空白など',
    description:
      '全角空白やノーブレークスペースなど、非 ASCII の空白を含む連続した空白が半角空白にまとまる。',
    decision: 'review',
    reason: '文字間隔や改行禁止が意図どおりに扱われるかを確認する。'
  },
  {
    id: 'text.markdown_heading',
    group: 'text',
    title: 'プレーンテキストの見出し記号',
    description:
      '原文の行頭にある Markdown の見出し記号が外れ、見出しの本文が残る。',
    decision: 'review',
    reason: '通知やプレビューで見出しの区切りが伝わるかを確認する。'
  },
  {
    id: 'text.markdown_fence',
    group: 'text',
    title: 'プレーンテキストのコードブロック',
    description:
      'コードブロックの囲みと開始行の言語指定が外れ、コード本文が残る。',
    decision: 'review',
    reason: '通知やプレビューでのコードの見え方を確認する。'
  },
  {
    id: 'reference.plain_text_destination',
    group: 'reference',
    title: 'プレーンテキストの引用・添付リンクの宛先',
    description:
      '明示リンクの宛先にあった引用・添付の固定ラベルが、原文で指定した URL に戻る。',
    decision: 'review',
    reason: '通知やプレビューに表示される URL の扱いを確認する。'
  },
  {
    id: 'link.text_encoding',
    group: 'link',
    title: 'プレーンテキストの URL のパーセント表記',
    description:
      '自動リンクに含まれるパーセントエンコードが表示用の文字に変わる。',
    decision: 'review',
    reason: 'エンコードのまま表示される部分と、文字に戻る部分を確認する。'
  },
  {
    id: 'link.text_angle',
    group: 'link',
    title: 'プレーンテキストの山括弧付き URL',
    description: '明示的なスキームを持つ自動リンクの山括弧が外れる。',
    decision: 'review',
    reason: '通知やプレビューで URL と周辺の本文の区切りを確認する。'
  },
  {
    id: 'link.invalid_utf8_label',
    group: 'link',
    title: 'URLラベルの不正UTF-8',
    description:
      '同じ URL のパーセント表記を表示用にデコードした際、置換文字 � の並びが変わる。',
    decision: 'review',
    reason: 'リンク先を保ったまま、読み取れないバイトの表示方法が変わる。'
  },
  {
    id: 'link.zero_width_boundary',
    group: 'link',
    title: 'ゼロ幅空白とURLの境界',
    description:
      'ゼロ幅空白の手前までが自動リンクになり、後続部分が通常の本文に戻る。',
    decision: 'review',
    reason: '見た目とクリック先の対応が変わるため、宛先を確認する。'
  },
  {
    id: 'link.unsupported_anchor',
    group: 'link',
    title: '許可外スキームのリンク要素',
    description:
      '旧出力でリンクだった許可外スキームの宛先が、ラベルだけの表示に変わる。',
    decision: 'review',
    reason: 'クリックできる範囲と表示内容への影響を確認する。'
  },
  {
    id: 'stamp.hex_recognition',
    group: 'stamp',
    title: '16進色スタンプの桁数',
    description:
      '桁数によって、通常スタンプと色スタンプの扱いや色の桁数が変わる。',
    decision: 'review',
    reason: '短縮色や透過色への対応と、桁数が不正な指定の表示を確認する。'
  },
  {
    id: 'image.empty_destination',
    group: 'image',
    title: '宛先が空の画像',
    description: '空の画像要素が、原文で指定した代替テキストに置き換わる。',
    decision: 'review',
    reason: '画像をまだ指定していない箇所の表示を確認する。'
  },
  {
    id: 'link.percent_label_case',
    group: 'link',
    title: 'URLラベルの %HH の大文字・小文字',
    description:
      'リンク先が同一で、表示用の URL にあるパーセント表記の英字の大小だけが異なる。',
    decision: 'cosmetic',
    reason: 'リンク先とパーセント表記が示すバイトが一致する。'
  },
  {
    id: 'stamp.color_notation',
    group: 'stamp',
    title: '同じ色を示す色スタンプの表記',
    description:
      '適用される色が同じで、16進色の大文字・小文字や HSL のカンマ周囲の空白だけが異なる。',
    decision: 'cosmetic',
    reason: '表示される色は同一で、ツールチップなどに出る色指定の表記が異なる。'
  },
  {
    id: 'math.diagnostic_title',
    group: 'math',
    title: 'KaTeXの診断ツールチップ',
    description: 'KaTeX エラー要素の診断 title の文字列や HTML 表記が変わる。',
    decision: 'cosmetic',
    reason: '診断メッセージはホバー時のツールチップに表示される。'
  },
  {
    id: 'link.domain_https',
    group: 'link',
    title: 'ドメインの HTTPS 補完',
    description:
      'スキームのないドメインの自動リンク先が HTTP から HTTPS に変わる。',
    decision: 'accepted',
    reason: 'スキームを省略したドメインの自動リンクには HTTPS を補完する。'
  },
  {
    id: 'link.domain_added',
    group: 'link',
    title: 'ドメインの自動リンク追加',
    description: '原文のドメインが新たに HTTPS リンクになる。',
    decision: 'accepted',
    reason: '現行の対象 TLD、原文の境界、補完後の宛先を照合。'
  },
  {
    id: 'image.fallback_label',
    group: 'image',
    title: '画像の代替リンクのラベル',
    description:
      '画像の代替リンクで先頭の ! が消え、空の代替テキストには [[画像]] が付く。',
    decision: 'review',
    reason: '画像をリンクとして表示する場合のラベルが変わる。'
  },
  {
    id: 'html.code_language',
    group: 'html',
    title: 'コードの lang-undefined 属性値',
    description: 'コード要素から lang-undefined クラスが取り除かれる。',
    decision: 'cosmetic',
    reason: 'コードの内容とほかの属性が一致する場合の表記差。'
  },
  {
    id: 'text.markdown_separator',
    group: 'text',
    title: 'プレーンテキストの区切り線',
    description: 'Markdown の区切り線が本文から外れる。',
    decision: 'review',
    reason: '前後の文章の区切りが伝わるかを確認する。'
  },
  {
    id: 'text.markdown_table',
    group: 'text',
    title: 'プレーンテキストの表',
    description: '表の外枠と区切り行が外れ、各行のセルが縦棒で区切られる。',
    decision: 'review',
    reason: '通知やプレビューで各列の対応が読み取れるかを確認する。'
  },
  {
    id: 'reference.inline_tail',
    group: 'reference',
    title: '引用・添付リンク直後の本文',
    description: 'リンク直後の固定ラベルが原文の本文に戻る。',
    decision: 'review',
    reason: 'リンクに続く文章が正しく復元されているかを確認する。'
  },
  {
    id: 'text.markdown_image',
    group: 'text',
    title: 'プレーンテキストの画像',
    description: '画像の Markdown 記法が代替テキストに置き換わる。',
    decision: 'review',
    reason: '通知やプレビューで画像の内容が伝わるかを確認する。'
  }
] as const satisfies readonly Rule[]

export type ClassificationId = (typeof classificationRules)[number]['id']
export type Classification = { tags: ClassificationId[]; complete: boolean }

export type ClassificationSelection =
  | ClassificationId
  | keyof typeof classificationGroups
  | 'all'
  | 'residual'
  | 'unclassified'

export const classificationWidth = 16
const completeBit = 1n << 63n

if (classificationRules.length > 63) {
  throw new Error('Classification index capacity exceeded')
}

const allowedBits = (1n << BigInt(classificationRules.length)) - 1n
const rulesById = new Map(classificationRules.map(rule => [rule.id, rule]))

function ruleFor(id: ClassificationId) {
  const rule = rulesById.get(id)
  if (!rule) throw new Error('Unknown classification: ' + id)

  return rule
}

export const classificationKeys = [
  'all',
  'residual',
  'unclassified',
  ...Object.keys(classificationGroups),
  ...classificationRules.map(rule => rule.id)
]

export function classificationMemberships(value: Classification) {
  const ids = new Set<string>([
    'all',
    ...value.tags,
    ...value.tags.map(tag => ruleFor(tag).group)
  ])

  if (!value.complete) ids.add('residual')
  if (!value.tags.length) ids.add('unclassified')

  return ids
}

export function encodeClassification(value: Classification) {
  let mask = value.complete ? completeBit : 0n

  for (const tag of value.tags) {
    const index = classificationRules.findIndex(rule => rule.id === tag)
    if (index < 0) throw new Error('Unknown classification: ' + tag)

    mask |= 1n << BigInt(index)
  }

  return mask.toString(16).padStart(classificationWidth, '0')
}

export function classificationAt(
  encoded: string,
  index: number
): Classification {
  const mask = BigInt(
    '0x' +
      encoded.slice(
        index * classificationWidth,
        (index + 1) * classificationWidth
      )
  )

  return {
    tags: classificationRules
      .filter((_, bit) => Boolean(mask & (1n << BigInt(bit))))
      .map(rule => rule.id),
    complete: Boolean(mask & completeBit)
  }
}

export function validClassifications(encoded: string, count: number) {
  if (
    encoded.length !== count * classificationWidth ||
    !/^[0-9a-f]*$/.test(encoded)
  ) {
    return false
  }

  for (let i = 0; i < count; i++) {
    const mask = BigInt(
      '0x' +
        encoded.slice(i * classificationWidth, (i + 1) * classificationWidth)
    )
    if (
      mask & ~(allowedBits | completeBit) ||
      (mask & completeBit && !(mask & allowedBits))
    ) {
      return false
    }
  }

  return true
}

export function needsReview(value: Classification) {
  return (
    !value.complete ||
    value.tags.some(tag => ruleFor(tag).decision === 'review')
  )
}

export function matchesClassification(
  value: Classification,
  selection: string
) {
  if (selection === 'all') return true
  if (selection === 'residual') return !value.complete
  if (selection === 'unclassified') return value.tags.length === 0

  return value.tags.some(
    tag => tag === selection || ruleFor(tag).group === selection
  )
}
