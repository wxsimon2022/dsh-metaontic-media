import { expect, test } from 'vitest'
import { renderSkill, validateSkill } from '../scripts/build/skill.mjs'
const file = renderSkill()
test.each(['version','display_name','display_name_en','description_zh','description_en'])('拒绝缺失或空白的 %s',field=>{
 const line=new RegExp('^'+field+':.*'上传技能使用 YAML 名称和描述', () => {
  expect(validateSkill(file)).toMatchObject({
    name: 'metaontic-media',
    description: expect.stringContaining('运行状态'),
  })
})
test.each([
  '\uFEFF' + file,
  file + '{{missing}}',
  file + '[缺失](assets/bad.png)',
  file.replace('scripts/index.mjs', 'scripts/other.mjs'),
  file.slice(4),
  file.replace(/^name:.+$/m, ''),
  file.replace(/^description:.+$/m, 'description: ""'),
  file.replace(/^description:.+$/m, 'description: ['),
  file + '\nMETAONTIC_API_KEY',
])('拒绝损坏或含凭证的技能 #%#', (text) => {
  expect(() => validateSkill(text)).toThrow()
})
, 'm')
 for(const replacement of ['', field+': " "']) expect(()=>validateSkill(file.replace(line,replacement))).toThrow()
})
test('上传技能使用 YAML 名称和描述', () => {
  expect(validateSkill(file)).toMatchObject({
    name: 'metaontic-media',
    description: expect.stringContaining('运行状态'),
  })
})
test.each([
  '\uFEFF' + file,
  file + '{{missing}}',
  file + '[缺失](assets/bad.png)',
  file.replace('scripts/index.mjs', 'scripts/other.mjs'),
  file.slice(4),
  file.replace(/^name:.+$/m, ''),
  file.replace(/^description:.+$/m, 'description: ""'),
  file.replace(/^description:.+$/m, 'description: ['),
  file + '\nMETAONTIC_API_KEY',
])('拒绝损坏或含凭证的技能 #%#', (text) => {
  expect(() => validateSkill(text)).toThrow()
})
