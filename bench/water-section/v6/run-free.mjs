import {readFileSync} from 'node:fs'
import {buildBridge} from './bridge-build.mjs'
import {checkFree} from './check-free.mjs'
const source=process.env.WORMER_BRIDGE?readFileSync(process.env.WORMER_BRIDGE,'utf8'):await buildBridge()
if(!source)throw Error('Set WORMER_LAB to the local path of tools/character-lab')
const {Wormer}=await import('data:text/javascript;base64,'+Buffer.from(source+'\nexport {Wormer}').toString('base64'))
await checkFree(Wormer)
