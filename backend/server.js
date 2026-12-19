require("dotenv").config();
const express=require("express"),cors=require("cors"),path=require("path"),fs=require("fs");
const app=express(),PORT=process.env.PORT||3000,HOST=process.env.HOST||'0.0.0.0';
const db=require("./db"),{ensureAssessmentWorkflowSchema}=require("./schema-compat"),{bumpSchoolVersion}=require("./services/school-change-version");
let databaseStartupState="initializing";
let lastSchemaError=null;
// Only a PostgreSQL SQLSTATE is published by the health endpoints. Raw driver
// messages can contain host names, ports and account names.
function publicDatabaseReason(error){
  const code=String(error?.code||'');
  return /^[0-9A-Z]{5}$/.test(code)?code:'database_unavailable';
}
app.use(cors());app.use(express.json({limit:"4mb"}));app.use(express.urlencoded({extended:true}));app.use((req,res,next)=>{if(req.path.startsWith("/api/")){res.setHeader("Content-Type","application/json; charset=utf-8");res.setHeader("Cache-Control","private, no-store");}next();});
app.use((req,res,next)=>{if(req.path.endsWith(".html"))res.setHeader("Cache-Control","no-store, no-cache, must-revalidate, proxy-revalidate");next();});app.use(express.static(path.join(__dirname,"..","public")));fs.mkdirSync(path.join(__dirname,"..","uploads"),{recursive:true});app.use('/uploads',express.static(path.join(__dirname,'..','uploads')));
// Liveness: the process is serving HTTP and can reach PostgreSQL. The schema
// readiness state is reported but never turns this endpoint unhealthy, because
// the hosting health check restarts the service on a non-200 response - and a
// restart restarts the schema work that has not finished yet.
app.get("/api/health",async(req,res)=>{
  try{
    await db.query("SELECT 1");
    res.status(200).json({ok:true,app:"ZELIMU CBC",version:"4.0.9",database:"connected",schema:databaseStartupState,timestamp:new Date().toISOString()});
  }catch(e){
    console.error("Health check database failure:",e.code||e.message);
    res.status(503).json({ok:false,app:"ZELIMU CBC",version:"4.0.9",database:"unavailable",schema:databaseStartupState,reason:publicDatabaseReason(e),timestamp:new Date().toISOString()});
  }
});
// Readiness: true only once the additive schema steps have completed, so
// operators and deployment tooling can see the real state without restarting
// the service while it is still preparing the database.
app.get("/api/ready",async(req,res)=>{
  const ready=databaseStartupState==="ready";
  try{await db.query("SELECT 1");}catch(e){return res.status(503).json({ok:false,ready:false,database:"unavailable",schema:databaseStartupState,reason:publicDatabaseReason(e)});}
  res.status(ready?200:503).json({ok:ready,ready,database:"connected",schema:databaseStartupState,lastError:lastSchemaError?{code:lastSchemaError.code||null,step:lastSchemaError.step||null,at:lastSchemaError.at}:null});
});
app.use("/api",(req,res,next)=>{
  if(!['POST','PUT','PATCH','DELETE'].includes(req.method))return next();
  res.once('finish',()=>{
    if(res.statusCode<200||res.statusCode>=300)return;
    const schoolId=req.user?.school_id||req.query?.school_id||req.originalUrl.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i)?.[0];
    if(schoolId)bumpSchoolVersion(String(schoolId)).catch(error=>console.error('Unable to record school change version:',error));
  });
  next();
});
app.use("/api/auth",require("./routes/auth"));
app.use("/api/platform",require("./routes/platform"));
app.use("/api/school",require("./routes/school"));
app.use("/api/settings",require("./routes/settings"));
app.use("/api/people",require("./routes/people"));
app.use("/api/assessments",require("./routes/assessments"));
app.use("/api/grading",require("./routes/grading"));
app.use("/api/merit-flex",require("./routes/merit-flex"));
app.use("/api/subject-deviation",require("./routes/subject-deviation"));
app.use("/api/merit",require("./routes/merit"));
app.use("/api/merit-weight-profiles",require("./routes/merit-v6-profiles"));
app.use("/api/merit-v6-term",require("./routes/merit-v6-term"));
app.use("/api/reports",require("./routes/reports"));
app.use("/api/results-centre",require("./routes/results-centre"));
app.use("/api/documents",require("./routes/documents"));
app.use("/api/communications",require("./routes/communications"));
app.use("/api/billing",require("./routes/billing"));
app.use("/api/finance",require("./routes/finance"));
app.use("/api/school-documents",require("./routes/school-documents"));
app.use("/api/school-certificates",require("./routes/school-certificates"));
app.use("/api/operations",require("./routes/operations"));
app.use("/api/biometrics",require("./routes/biometrics"));
app.use("/api/timetable-generator",require("./routes/timetable-generator"));
app.use("/api/timetable-config",require("./routes/timetable-config"));
app.use("/api/resources",require("./routes/resources"));
app.use("/api/extended",require("./routes/extended"));app.use("/api/docx-import",require("./routes/docx-import"));
app.use("/api/sync",require("./routes/sync"));
app.use("/api", (req,res)=>res.status(404).json({error:"API endpoint not found",method:req.method,path:req.originalUrl}));
app.get("/{*splat}",(req,res)=>res.sendFile(path.join(__dirname,"..","public","index.html")));
app.use((err,req,res,next)=>{console.error("Unhandled request error:",err);if(res.headersSent)return next(err);if(req.path.startsWith("/api/"))return res.status(err.status||500).json({error:err.message||"Internal server error."});return res.status(err.status||500).send("Internal server error.");});
// Open the HTTP port immediately so Render can detect the service.
// Database compatibility checks continue in the background.
const server = app.listen(PORT, HOST, () => {
  console.log(`ZELIMU CBC listening on ${HOST}:${PORT}`);
});

async function runDatabaseCompatibilityChecks() {
  try {
    databaseStartupState="initializing";
    console.log("ZELIMU CBC: checking database compatibility...");
    const startedAt=Date.now();
    // One advisory lock covers the whole bootstrap sequence so that the old and
    // the new instance never create the same tables at the same moment.
    await require("./ddl").withStartupLock(async()=>{
      await ensureAssessmentWorkflowSchema();
      await require("./extended-schema")();
    });
    databaseStartupState="ready";
    lastSchemaError=null;
    console.log(`ZELIMU CBC: database compatibility checks completed in ${Date.now()-startedAt}ms.`);
  } catch (e) {
    databaseStartupState="initialization_failed";
    lastSchemaError={code:e.code||null,step:null,at:new Date().toISOString()};
    console.error("ZELIMU CBC database compatibility check failed:", e.code||"", e.message||e);
    // The failing statement is logged by the schema bootstrap connection, which
    // keeps /api/ready actionable instead of reporting a bare 503.
  }
}

// Only one compatibility run may be in flight, and a permanent failure must not
// re-run DDL, and take table locks, every 30 seconds forever.
let startupRunInFlight=null;
let startupRetryCount=0;
async function startDatabaseRecovery() {
  if (startupRunInFlight) return startupRunInFlight;
  startupRunInFlight=(async()=>{
    await runDatabaseCompatibilityChecks();
    if (databaseStartupState==="ready"){startupRetryCount=0;return;}
    startupRetryCount=Math.min(startupRetryCount+1,6);
    const baseDelay=Math.max(Number(process.env.DB_STARTUP_RETRY_MS||30000),5000);
    const delay=Math.min(baseDelay*Math.pow(2,startupRetryCount-1),300000);
    console.warn(`ZELIMU CBC: schema compatibility not ready; retrying in ${Math.round(delay/1000)}s (attempt ${startupRetryCount}).`);
    const retry=setTimeout(()=>{startupRunInFlight=null;startDatabaseRecovery().catch(error=>console.error("ZELIMU CBC: schema recovery failed:",error.code||error.message));},delay);
    retry.unref();
  })().catch(error=>{
    startupRunInFlight=null;
    console.error("ZELIMU CBC: schema recovery aborted:",error.code||error.message);
  });
  return startupRunInFlight;
}

// Node terminates on an unhandled rejection by default. A single unawaited
// promise inside a route must not take the whole school portal offline.
process.on("unhandledRejection",reason=>{
  console.error("Unhandled promise rejection:",reason?.code||reason?.message||reason);
});
process.on("uncaughtException",error=>{
  console.error("Uncaught exception:",error?.stack||error);
});

startDatabaseRecovery();
