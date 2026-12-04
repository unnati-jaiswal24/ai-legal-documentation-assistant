import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_MESSAGE_LENGTH, intakeHistory } from '../api/ai/intakeLimits.js';
test('full scenario fits and retries do not duplicate the failed user turn', () => {
  assert.equal(MAX_MESSAGE_LENGTH,8000);
  const messages=[{role:'user',content:'First details'},{role:'assistant',content:'Question'},{role:'user',content:'Failed details'}];
  assert.deepEqual(intakeHistory(messages,true),[{role:'user',content:'First details'}]);
  assert.deepEqual(intakeHistory(messages),[{role:'user',content:'First details'},{role:'user',content:'Failed details'}]);
  assert.equal(intakeHistory(Array.from({length:20},(_,i)=>({role:'user',content:String(i)}))).length,8);
  assert.deepEqual(intakeHistory([{role:'user',content:'x'.repeat(8000)}],false,'y'.repeat(8000)),[]);
});
