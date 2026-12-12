const test=require('node:test');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');

async function waitForServer(url, timeoutMs=5000){
  const started=Date.now();
  while(Date.now()-started<timeoutMs){
    try{
      const response=await fetch(url,{signal:AbortSignal.timeout(500)});
      await response.arrayBuffer();
      return response.status;
    }catch{}
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  throw new Error('Server did not start');
}

test('database startup failure does not gate the homepage or login API',async()=>{
  const port=33123;
  const child=spawn(process.execPath,['backend/server.js'],{
    cwd:process.cwd(),
    env:{...process.env,PORT:String(port),DATABASE_URL:'',DB_STARTUP_RETRY_MS:'60000'},
    stdio:'ignore'
  });
  try{
    await waitForServer(`http://127.0.0.1:${port}/`);
    const homepage=await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(homepage.status,200);

    const login=await fetch(`http://127.0.0.1:${port}/api/auth/login`,{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({email:'test@example.com',password:'invalid'})
    });
    assert.notEqual(login.status,503);
  }finally{
    child.kill('SIGTERM');
  }
});
