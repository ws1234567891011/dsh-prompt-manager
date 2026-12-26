import React, { useMemo } from 'react'
import { MAX_ACTIVE_BYTES, MAX_TOTAL_BYTES } from '../lib/shared.js'
import { MAX_FILE_BYTES } from '../lib/format.js'
import { fileInsights, ruleInsights } from './insights.js'
import style from './insights.css'

function Budget({ t, label, value, limit, title }) {
  if (value == null) return null
  const over = limit && value > limit
  return <div title={title} className={over ? 'dpm-red' : ''}>
    <dt>{label}</dt><dd>{value}{limit && ` / ${limit}`}</dd>
    {over && <dd role="status">{t('insightOver', { count: value - limit })}</dd>}
  </div>
}

function Duplicates({ t, label, groups, selected, select }) {
  if (!groups.length) return null
  return <details className="dpm-insight-duplicates">
    <summary>{t(label, { count: groups.length })}</summary>
    <ul>{groups.map(group => <li key={group[0].id}>
      {group.map(({ id, position, name }) => {
        const display = name || t('unnamed')
        const action = t('insightGo', { position, name: display })
        return <button key={id} type="button" aria-current={id === selected} title={action} aria-label={action}
          onClick={() => select(id)}>{position}. <bdi>{display}</bdi></button>
      })}
    </li>)}</ul>
  </details>
}

function RuleInsights({ t, doc: { rules, selected }, select }) {
  const { single, total, active, texts, names } = useMemo(() => ruleInsights(rules, selected), [rules, selected])
  return <>
    <div className="dpm-insight-line">
      <span>{t('insightBytes')}</span>
      <dl>
        <Budget t={t} label={t('insightSingle')} value={single}/>
        <Budget t={t} label={t('insightAll')} value={total} limit={MAX_TOTAL_BYTES}/>
        <Budget t={t} label={t('insightActive')} value={active} limit={MAX_ACTIVE_BYTES} title={t('insightActiveHint')}/>
      </dl>
    </div>
    <Duplicates {...{ t, selected, select }} label="insightTexts" groups={texts}/>
    <Duplicates {...{ t, selected, select }} label="insightNames" groups={names}/>
  </>
}

function FileInsights({ t, doc: { file, text } }) {
  const info = useMemo(() => fileInsights(file.format, text), [file.format, text])
  return <>
    {info.size != null && <div className="dpm-insight-line">
      <span>{t(info.bom ? 'insightBom' : 'insightPlain')}</span>
      <span>{info.mixed ? t('insightMixed') : info.eol || t('insightNoBreaks')}</span>
      <span>{t(info.finalNewline ? 'insightFinal' : 'newline')}</span>
      <span>{t('insightSize')} <strong>{info.size} / {MAX_FILE_BYTES}</strong></span>
    </div>}
    {info.problem && <div role="status" className="dpm-red">{t(info.problem, info.details)}</div>}
  </>
}

export function Insights({ t, doc, select }) {
  const rules = doc.kind === 'rules'
  if (rules ? !doc.rules.length : !doc.editing) return null
  return <div className="dpm-insights">
    <style>{style}</style>
    {rules ? <RuleInsights {...{ t, doc, select }}/> : <FileInsights {...{ t, doc }}/>}
  </div>
}
