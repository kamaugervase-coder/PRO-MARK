const test=require('node:test');
const assert=require('node:assert/strict');
const {feeTotals}=require('../public/js/zelimu-fees-workspace.js');

test('one learner\'s advance payment does not hide what another learner owes',()=>{
 const totals=feeTotals([{balance:8500},{balance:'-1500.00'},{balance:0},{balance:'10000.50'}]);
 assert.equal(totals.owed,18500.5);
 assert.equal(totals.credit,1500);
 assert.deepEqual([totals.owing,totals.inCredit,totals.cleared],[2,1,1]);
});

test('owed less paid in advance equals charges less payments and approved credits',()=>{
 const rows=[{total_charged:18500,total_paid:20000,total_credits:0},{total_charged:18500,total_paid:5000,total_credits:500},{total_charged:18500,total_paid:18500,total_credits:0}]
  .map(r=>({...r,balance:r.total_charged-r.total_paid-r.total_credits}));
 const totals=feeTotals(rows);
 const net=rows.reduce((sum,r)=>sum+r.total_charged-r.total_paid-r.total_credits,0);
 assert.equal(totals.owed-totals.credit,net);
 assert.equal(totals.owed,13000);
 assert.equal(totals.credit,1500);
});

test('an empty or missing list gives zero totals',()=>{
 assert.deepEqual(feeTotals(undefined),{owed:0,credit:0,owing:0,inCredit:0,cleared:0});
});
