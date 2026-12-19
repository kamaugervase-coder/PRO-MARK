const test=require('node:test');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');

async function waitForServer(url,timeoutMs=5000){
  const started=Date.now();
  while(Date.now()-started<timeoutMs){
    try{const response=await fetch(url,{signal:AbortSignal.timeout(500)});await response.arrayBuffer();return response.status;}catch{}
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  throw new Error('Server did not start');
}

test('schema bootstrap description never echoes connection details',()=>{
  const {describe}=require('../backend/ddl');
  const long='ALTER TABLE marks ADD COLUMN '+ 'x'.repeat(400);
  const described=describe(long);
  assert.ok(described.length<=203,'statement preview must be truncated for logs');
  assert.ok(!/postgres:\/\/|password|sslmode/i.test(describe('CREATE TABLE t(a int)')));
});

test('health stays a liveness probe and readiness reports the schema state',async()=>{
  const port=33124;
  const child=spawn(process.execPath,['backend/server.js'],{
    cwd:process.cwd(),
    env:{...process.env,PORT:String(port),DATABASE_URL:'',PGHOST:'127.0.0.1',PGPORT:'1',DB_STARTUP_RETRY_MS:'60000'},
    stdio:'ignore'
  });
  try{
    await waitForServer(`http://127.0.0.1:${port}/`);

    const homepage=await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(homepage.status,200,'a database outage must not take the public entry page offline');

    const health=await fetch(`http://127.0.0.1:${port}/api/health`);
    const healthBody=await health.json();
    assert.equal(health.status,503,'liveness is 503 while the database is unreachable');
    assert.equal(healthBody.database,'unavailable');
    assert.match(String(healthBody.schema),/^(initializing|ready|initialization_failed)$/);
    assert.ok(!/connect ECONNREFUSED|password|DATABASE_URL/i.test(JSON.stringify(healthBody)),
      'health must not leak connection details');
    assert.ok(healthBody.reason,'health reports a machine-readable reason code');

    const ready=await fetch(`http://127.0.0.1:${port}/api/ready`);
    const readyBody=await ready.json();
    assert.equal(ready.status,503,'readiness is 503 until the additive schema steps complete');
    assert.equal(readyBody.ready,false);
    assert.match(String(readyBody.schema),/^(initializing|ready|initialization_failed)$/);
    assert.ok(!/ECONNREFUSED|5432/i.test(JSON.stringify(readyBody)),'readiness must not leak connection details');

    // The service must survive request-level database failures.
    const login=await fetch(`http://127.0.0.1:${port}/api/auth/login`,{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({email:'nobody@example.test',password:'not-a-real-password'})
    });
    assert.notEqual(login.status,503);

    const afterFailure=await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(afterFailure.status,200,'the process must still serve traffic after a database error');
  }finally{
    child.kill('SIGTERM');
  }
});

test('a failing schema statement never exits the process',async()=>{
  const port=33125;
  const child=spawn(process.execPath,['backend/server.js'],{
    cwd:process.cwd(),
    env:{...process.env,PORT:String(port),DATABASE_URL:'',PGHOST:'127.0.0.1',PGPORT:'1',DB_STARTUP_RETRY_MS:'5000'},
    stdio:'ignore'
  });
  try{
    await waitForServer(`http://127.0.0.1:${port}/`);
    await new Promise(resolve=>setTimeout(resolve,1500));
    assert.equal(child.exitCode,null,'schema failures must not terminate the service');
    const health=await fetch(`http://127.0.0.1:${port}/api/health`,{signal:AbortSignal.timeout(15000)});
    await health.arrayBuffer();
    assert.equal(child.exitCode,null,'health probes must not terminate the service');
  }finally{
    child.kill('SIGTERM');
  }
});
