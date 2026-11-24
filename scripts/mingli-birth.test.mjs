import test from 'node:test'
import assert from 'node:assert/strict'
import { EMPTY_BIRTH, birthIssues, birthFromForm } from '../packages/joyhouse-dsh-mingli/src/client/birth-form.ts'

test('explicit clock selections distinguish midnight and exact hours from missing values',()=>{
  const form={...EMPTY_BIRTH,calendar:'lunar',year:'2024',month:'1',day:'1',hour:'11'}
  assert.deepEqual(birthIssues(form),{minute:'birthMinuteRequired'})
  assert.throws(()=>birthFromForm(form),/INVALID_INPUT/)
  const exact=birthFromForm({...form,minute:'0'})
  assert.equal(exact.hour,11);assert.equal(exact.minute,0);assert.equal(exact.second,0)
  const midnight=birthFromForm({...form,hour:'0',minute:'0',second:'59'})
  assert.equal(midnight.hour,0);assert.equal(midnight.second,59)
  assert.deepEqual(birthIssues({...form,hour:'',minute:'',second:''}),{hour:'birthHourRequired',minute:'birthMinuteRequired',second:'birthSecondRequired'})
})
test('solar and lunar dates have independent validation with the same explicit clock',()=>{
  const solar={...EMPTY_BIRTH,solar:'2024-02-29',hour:'23',minute:'59'}
  assert.deepEqual(birthIssues(solar),{})
  assert.equal(birthFromForm(solar).day,29)
  for(const date of ['', '2024-02','2023-02-29','2024-02-30'])assert.ok(birthIssues({...solar,solar:date}).solar)
  const lunar={...solar,calendar:'lunar',year:'2024',month:'1',day:'30'}
  assert.deepEqual(birthIssues(lunar),{})
  assert.ok(birthIssues({...lunar,day:'31'}).day)
  assert.ok(birthIssues({...lunar,year:'199'}).year)
  for(const [key,value]of [['hour','24'],['minute','60'],['second','-1'],['hour','1.5']])assert.ok(birthIssues({...solar,[key]:value})[key])
})
