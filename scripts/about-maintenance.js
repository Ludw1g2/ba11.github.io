'use strict'

const { execFileSync } = require('child_process')

function runGit (hexo, args) {
  return execFileSync('git', args, {
    cwd: hexo.base_dir,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore']
  }).trim()
}

function getRemoteRef (hexo) {
  try {
    const branch = runGit(hexo, ['rev-parse', '--abbrev-ref', 'HEAD'])
    const remote = runGit(hexo, ['config', `branch.${branch}.remote`]) || 'origin'
    const mergeRef = runGit(hexo, ['config', `branch.${branch}.merge`])
    const remoteBranch = mergeRef.replace(/^refs\/heads\//, '')
    const ref = `${remote}/${remoteBranch}`
    runGit(hexo, ['rev-parse', '--verify', ref])
    return ref
  } catch (error) {
    return 'HEAD'
  }
}

function formatDate (isoString) {
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return isoString

  const parts = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).formatToParts(date)

  const get = type => parts.find(part => part.type === type).value
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}:${get('second')} UTC+08:00`
}

function getMaintenanceInfo (hexo) {
  const ref = getRemoteRef(hexo)
  const hash = runGit(hexo, ['log', '-1', '--format=%h', ref])
  const isoDate = runGit(hexo, ['log', '-1', '--format=%cI', ref])
  const subject = runGit(hexo, ['log', '-1', '--format=%s', ref])

  return {
    ref,
    hash,
    isoDate,
    displayDate: formatDate(isoDate),
    subject
  }
}

hexo.extend.generator.register('site_maintenance', function () {
  let info
  try {
    info = getMaintenanceInfo(hexo)
  } catch (error) {
    hexo.log.warn(`Unable to generate site maintenance info: ${error.message}`)
    info = {
      ref: 'HEAD',
      hash: '',
      isoDate: new Date().toISOString(),
      displayDate: formatDate(new Date().toISOString()),
      subject: '构建时未能读取 Git 提交信息'
    }
  }

  return {
    path: 'site-maintenance.json',
    data: JSON.stringify(info, null, 2)
  }
})
