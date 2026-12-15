import path from 'node:path'

import { captureProcess } from '../../workspace/infrastructure/process.ts'

export class GitRepo {
  constructor(public repoPath: string) {}

  async exec(args: string[]) {
    return captureProcess('git', args, path.resolve(this.repoPath))
  }

  async revParse(ref: string) {
    return (await this.exec(['rev-parse', ref])).trim()
  }

  async fetchMaster() {
    await this.exec(['fetch', '--no-tags', 'origin', 'refs/heads/master'])
    return this.revParse('FETCH_HEAD')
  }

  async show(ref: string, file: string) {
    return this.exec(['show', `${ref}:${file}`])
  }
}
