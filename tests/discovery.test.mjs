import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fixture, load } from "./fixture.mjs";

const { attachAgents } = load("../server/agents.ts");
const { finishSetup } = load("../server/setup.ts");
const { sshJob } = load("../shared/switchboard.ts");

test("discover existing chats across pages and queue a message without sharing", async t => {
  const { store, api, host, state, client, agent, packet, queued } = fixture(t);
  store.update({ projects: [] });
  state.allowAll = true;
  state.self.projects = { general: "full" };
  state.peers[0].projects = { general: "full" };
  const calls = [];
  api.agents.list = async ({ page, filter }) => {
    calls.push(page.cursor);
    assert.equal(filter.excludeSubagents, true);
    return page.cursor ? { entries: [{agent: {...agent, status: "idle", title: "Deploy notes"}}], pageInfo: {} }
      : { entries: [{background:true}, {internal:true}, {archivedAt:"x"}, {providerUnavailable:true}].map((extra, i) =>
        ({agent:{...agent, id: "private-" + i, status: "running", ...extra}})), pageInfo: {hasMore:true,nextCursor:"2"} };
  };
  client.watch = () => () => {};
  client.publish = async profile => { state.self.endpoints = profile.endpoints; };
  host.attach(api);
  await host.refresh();
  assert.deepEqual(calls,[undefined,"2"]);
  const endpoints = state.self.endpoints;
  assert.deepEqual(endpoints.map(e => e.title), ["Inbox", "Deploy notes"]);
  assert(!JSON.stringify(endpoints).includes(agent.cwd));
  client.inbox = async () => [packet(1, {project:"general",target:endpoints[1].address,kind:"message"})];
  await host.refresh();
  assert.equal(queued.length,1);
  state.allowAll = false;
  await host.refresh();
  assert.equal(store.opened.size,0);
  assert.deepEqual(state.self.endpoints,[]);
  host.stop();
});

test("running chats receive queued messages without interrupting the turn", async t => {
  const { store, api, host, state, client, agent, packet, queued } = fixture(t);
  store.update({ projects: [] });
  state.allowAll = true;
  state.self.projects = state.peers[0].projects = { general: "full" };
  Object.assign(agent, { status: "running", activeTurn: true });
  api.agents.list = async () => ({ entries: [{ agent }], pageInfo: {} });
  client.watch = () => () => {};
  client.publish = async profile => { state.self.endpoints = profile.endpoints; };
  host.attach(api);
  await host.refresh();
  const address = state.self.endpoints.find(e => e.address.startsWith("agent-")).address;
  client.inbox = async () => [packet(1, { project: "general", target: address })];
  await host.refresh();
  assert.equal(queued.length, 1);
  assert.equal(queued[0][1].activeTurnBehavior, "queue");
  agent.archivedAt = new Date().toISOString();
  client.inbox = async () => [packet(2, { project: "general", target: address })];
  await host.refresh();
  assert.equal(queued.length, 1);
  host.stop();
});

test("setup accepts only a one-time pairing request", async t => {
  const {host,store} = fixture(t);
  const dir = join(store.dir,"setup");
  mkdirSync(dir,{mode:0o700});
  const input = join(dir,"request");
  const change = {action:"pair",url:"https://example.invalid",name:"lab",code:"12345678"};
  let calls = 0;
  host.change = async (revision, request) => {
    calls++;
    assert.deepEqual(request,change);
    assert.equal(existsSync(input),false);
    return {view:{device:{},status:"Connected"},error:""};
  };
  writeFileSync(input,JSON.stringify(change));
  await finishSetup(host);
  assert.equal(readFileSync(join(dir,"result"),"utf8"),"paired");
  writeFileSync(input,JSON.stringify({action:"disconnect"}));
  await finishSetup(host);
  assert.equal(calls,1);
});

test("only a current owner-defined job can run over SSH", async t => {
  const { host, agent, api, state, store, home } = fixture(t);
  const job = {project:"atlas",host:"nas",name:"disk",command:"df -h"};
  assert(!sshJob.safeParse({...job,host:"-oProxyCommand"}).success);
  assert(!sshJob.safeParse({...job,host:"untrusted host"}).success);
  host.state = state;
  const saved = await host.change(0,{action:"ssh-add",job});
  assert.equal(saved.error,"");
  assert(!JSON.stringify(saved.view).includes(job.command));
  let open;
  attachAgents({addHook: (_, fn) => { open = fn; }},host);
  const request = {purpose:"interactive",agentId:agent.id,cwd:agent.cwd,tools:[],
    capabilities:{tools:true,disabledTools:["switchboard_ssh"]}};
  const ctx={paseo:api,agent};
  assert(!(await open({request},ctx)).tools.some(t=>t.name==="switchboard_ssh"));
  request.capabilities.disabledTools=[];
  const tool=(await open({request},ctx)).tools.find(t=>t.name==="switchboard_ssh");
  assert.deepEqual((await tool.execute({},ctx)).structuredContent.jobs,[{job:"disk",host:"nas"}]);
  assert((await tool.execute({job:"disk",command:"other"},ctx)).isError);
  if(process.platform!=="win32"){
    const path=process.env.PATH;
    t.after(()=>{process.env.PATH=path;});
    writeFileSync(join(home,"ssh"),'#!/bin/sh\nprintf "%s\\n" "$@"\n',{mode:0o700});
    process.env.PATH=home;
    const result=await tool.execute({job:"disk"},ctx);
    assert.match(result.structuredContent.output,/StrictHostKeyChecking=yes/);
    assert.match(result.structuredContent.output,/--\nnas\ndf -h\n$/);
    process.env.PATH=path;
  }
  state.self.projects.atlas="read";
  assert((await tool.execute({job:"disk"},ctx)).isError);
  state.self.projects.atlas="full";
  await host.change(store.current.revision,{action:"ssh-remove",project:"atlas",name:"disk"});
  assert((await tool.execute({job:"disk"},ctx)).isError);
  host.stop();
});
