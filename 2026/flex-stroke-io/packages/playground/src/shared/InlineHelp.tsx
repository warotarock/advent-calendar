import React, { useState } from 'react'

export interface FormControlWithHelpProps {
  /** パラメータのラベル */
  label: string
  /** 関連付ける input 要素の id（省略時は span として描画） */
  htmlFor?: string
  /** ラベルの左側に配置するコントロール（チェックボックス等） */
  leftControl?: React.ReactNode
  /** ラベル行の右側に表示する現在値 */
  rightValue?: React.ReactNode
  /** ? ボタン押下時にインライン展開する説明文 */
  helpText: React.ReactNode
  /** コントロール本体（input range やボタングループなど） */
  children?: React.ReactNode
}

/**
 * ラベル横に (?) トグルボタンを持ち、クリックで直下に説明文をインライン展開できるフォームコントロール
 */
export const FormControlWithHelp: React.FC<FormControlWithHelpProps> = ({
  label,
  htmlFor,
  leftControl,
  rightValue,
  helpText,
  children,
}) => {
  const [isOpen, setIsOpen] = useState(false)

  return (
    <div className="form-control" style={{ margin: 0 }}>
      <div className="form-label-row">
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
          {leftControl}
          {htmlFor ? <label htmlFor={htmlFor} style={{ cursor: leftControl ? 'pointer' : undefined }}>{label}</label> : <span>{label}</span>}
          <button
            type="button"
            className={`help-toggle-btn ${isOpen ? 'active' : ''}`}
            aria-expanded={isOpen}
            aria-label={`${label}の説明を${isOpen ? '閉じる' : '表示'}`}
            title="説明を表示/非表示"
            onClick={() => setIsOpen((prev) => !prev)}
          >
            ?
          </button>
        </div>
        {rightValue !== undefined && <span className="value-text">{rightValue}</span>}
      </div>

      {isOpen && <div className="inline-help-box">{helpText}</div>}

      {children}
    </div>
  )
}
