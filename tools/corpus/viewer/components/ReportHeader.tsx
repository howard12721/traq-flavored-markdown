import { useContext } from 'react'

import { type ReportMetadata, profilesFor } from '../../protocol/report.ts'
import { PreviewStyles } from '../preview/context.ts'
import { profileLabels } from '../profiles.ts'

const number = (value: number) =>
  value.toLocaleString('ja-JP', { maximumFractionDigits: 2 })

export function ReportHeader({ metadata }: { metadata: ReportMetadata }) {
  const styles = useContext(PreviewStyles)
  const results = profilesFor(metadata.run).flatMap(profile => {
    const result = metadata.results[profile]
    return result ? [{ profile, result }] : []
  })

  return (
    <header className="top">
      <div>
        <p className="eyebrow">BEFORE → AFTER</p>
        <h1>Markdown 差分一覧</h1>
        <p id="overview">
          {number(metadata.messages)} 件を比較 · 差分のある結果のみ · 1ページ{' '}
          {number(metadata.pageSize)}件 · 単独ファイルでオフライン閲覧
        </p>
        {styles?.fallback && (
          <p>
            比較時の CSS が見つからないため、before にも after
            のスタイルを適用しています。
          </p>
        )}
      </div>
      <details className="speed">
        <summary>速度比較（参考）</summary>
        <div id="speed">
          <SpeedTable results={results} />
          <p>
            同一入力でウォームアップ後に計測（指定上限{' '}
            {number(metadata.run.warmups)} 件）。before / after
            の実行順は交互。収集・ファイル出力・画面表示の時間は含みません。各モードを順に実行した際の参考値です。
          </p>
          {results.map(({ profile, result }) => (
            <p key={profile}>
              {profileLabels[profile]} ウォームアップ実施:{' '}
              {number(result.actualWarmups)} 件。初期化: before{' '}
              {number(result.initialization.beforeMs)} ms / after{' '}
              {number(result.initialization.afterMs)} ms。
            </p>
          ))}
          <p>
            S-UI は同一の固定参照・スタンプデータを使用。
            {metadata.results.plainText &&
              'traQ は選択したリビジョンの Parse と Rust PlainTextRenderer が返すプレーンテキストを比較。'}
            モジュール読込は除きます。
          </p>
        </div>
      </details>
    </header>
  )
}

function SpeedTable({
  results
}: {
  results: readonly {
    profile: ReturnType<typeof profilesFor>[number]
    result: NonNullable<
      ReportMetadata['results'][keyof ReportMetadata['results']]
    >
  }[]
}) {
  return (
    <table>
      <thead>
        <tr>
          <th>表示</th>
          <th>平均 before / after (µs)</th>
          <th>中央値 before / after (µs)</th>
          <th>p95 before / after (µs)</th>
          <th>after / before</th>
        </tr>
      </thead>
      <tbody>
        {results.map(({ profile, result: data }) => (
          <tr key={profile}>
            <td>{profileLabels[profile]}</td>
            <td>
              {number(data.before.meanUs)} / {number(data.after.meanUs)}
            </td>
            <td>
              {number(data.before.p50Us)} / {number(data.after.p50Us)}
            </td>
            <td>
              {number(data.before.p95Us)} / {number(data.after.p95Us)}
            </td>
            <td>
              {data.before.meanUs > 0
                ? `${number(data.after.meanUs / data.before.meanUs)} 倍`
                : '—'}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
