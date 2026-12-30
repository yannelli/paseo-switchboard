export type Kind='message'|'ask'|'delegate'|'reply'|'result'|'error'|'dispatch'|'decision'|'action'|'read'|'handled'|'observe'|'remote'|'remote-result'|'invalid';
export type Credentials={url:string,id:string,token:string,privateKey:import("node:crypto").webcrypto.JsonWebKey,key:string,name:string,kind:'host'|'browser'}
export type Body={priority?:"queue"|"steer"|"interrupt",title:string,text:string,itemId?:string,revision?:number,actions?:boolean,status?:string,owner?:string,url?:string,history?:string[],action?:'done'|'answer',note?:string,ref?:string}
export type Workspace={project:string,id:string,name:string}
export type Endpoint={workspace?:string,provider?:string,readOnly?:boolean,project:string,address:string,title:string,status?:"running"|"idle",capabilities:string[]}
export type Chat={project:string,address:string,title:string,status:string,workspace?:string,provider?:string}
export type Profile={chats?:Chat[],workspaces?:Workspace[],description:string,tags:string[],platform:string,endpoints:Endpoint[]}
export type Peer=Profile & {external?:boolean,id:string,name:string,kind:'host'|'browser',key:string,online:boolean,seen:number,projects:Record<string,'read'|'full'>}
export type State={messageDisclaimer?:boolean,chatDirectory?:boolean,directory?:boolean,updates?:boolean,endpointStatus?:boolean,endpointReadOnly?:boolean,excluded?:string[]|null,allowAll?:boolean,admin?:boolean,self:Peer,peers:Peer[],vapid:string,passkey:boolean}
export type Message={to:string,project:string,source:string,target:string,kind:Kind,body:Body,thread?:string,id?:string,ttl?:number}
export type Event=Required<Omit<Message,'ttl'>> & {from:string,created:number,expires:number,seq:number,delivered:boolean}
export function pair(url:string,code:string,name:string,kind:Credentials["kind"]):Promise<Credentials>
export function fingerprint(key:string):Promise<string>
export function connect(credentials:Credentials):{
 state(projects?:string[]):Promise<State>
 reportVersion(info:{version:string,boot:string,platform:"linux"|"darwin"|"win32"|"manual"}):Promise<void>
 dispatch(input:{fingerprint:string,version?:string,board?:string,notify?:boolean}):Promise<{key?:string,version?:string,edit?:string}>
 dispatchBox(peerKey:string,version:string):Promise<{
  seal(kind:"board",value:unknown):Promise<string>
  open(kind:"edit",value:string):Promise<unknown>
 }>
 manage(command:unknown):Promise<unknown>
 publish(profile:Profile):Promise<void>
 send(input:Message):Promise<Event>
 inbox(after?:number):Promise<Event[]>
 ack(ids:string[]):Promise<void>
 watch(callback:()=>void):()=>void
}
