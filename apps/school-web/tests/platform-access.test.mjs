import test from 'node:test';
import assert from 'node:assert/strict';
import {isPlatformOwnerEmail} from '../auth-server.mjs';
import {resolveWorkspaceAccount} from '../account-workspaces.mjs';
test('additional owners retain the original owner and require exact email matches',()=>{
 const env={PLATFORM_OWNER_EMAIL:'primary@example.com',PLATFORM_OWNER_EMAILS:' Partner@example.com, other@example.com '};
 for(const email of ['primary@example.com','partner@example.com','OTHER@example.com']) assert.equal(isPlatformOwnerEmail(email,env),true);
 for(const email of ['',null,'partner','example.com','partner@example.com.attacker.test','stranger@example.com']) assert.equal(isPlatformOwnerEmail(email,env),false);
 assert.equal(isPlatformOwnerEmail('partner@example.com',{}),false);
 assert.equal(isPlatformOwnerEmail('partner@example.com',{PLATFORM_OWNER_EMAIL:'primary@example.com'}),false);
});
test('session discovery grants configured partners the platform role without school lookup',async()=>{
 const result=await resolveWorkspaceAccount({query:async()=>{throw Error('Unexpected school lookup');}},
  {id:'partner-id',email:'partner@example.com'}, {},
  email=>isPlatformOwnerEmail(email,{PLATFORM_OWNER_EMAILS:'partner@example.com'}));
 assert.equal(result.user.role,'platform_owner');
 assert.equal(result.user.id,'partner-id');assert.equal(result.school,null);
 assert.deepEqual(result.workspaces,[]);
});
