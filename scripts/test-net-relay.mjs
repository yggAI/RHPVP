// 联机纯中继输入流实测：房主/房客双 Net 实例对本地服务器，检验输入消息的到达与丢失
import { Net } from '../src/game/net.ts';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fail = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS' : 'FAIL') + ' | ' + msg); if (!cond) fail++; };

const host = new Net();
const guest = new Net();

const BASE = 'http://localhost:3000';
for (const n of [host, guest]) {
  const orig = n.api.bind(n);
  n.api = (path, opts) => orig(BASE + path, opts); // Node fetch 不支持相对路径
}

const r0 = await host.createRoom('H', 0, 0);
const r = await guest.joinRoom(r0.code, 'G', 1, 0);
ok(!!r0.code && !!r.token, '建房/加入成功（房间 ' + r0.code + '）');

const hostInputs = [];
host.onMessage = (d) => { if (d.t === 'input') hostInputs.push({ at: Date.now(), right: !!d.right, shoot: !!d.shoot, jump: !!d.jump }); };

let hostOpen = false, guestOpen = false;
host.onOpen = () => { hostOpen = true; };
guest.onOpen = () => { guestOpen = true; };

await host.hostWaitForGuest(() => {});
await guest.guestConnect();
await wait(600);
ok(hostOpen && guestOpen && host.relayMode && guest.relayMode, '双方均进入中继模式（无直连等待）');

// 1) 房客按住右 600ms
guest.send({ t: 'input', right: true, mx: 100, my: 100 });
await wait(600);
guest.send({ t: 'input', right: false, mx: 100, my: 100 });
await wait(500);
const rightReceived = hostInputs.some((x) => x.right);
const releaseReceived = hostInputs.some((x) => !x.right);
ok(rightReceived && releaseReceived, `按住/松开右方向键均到达房主（${hostInputs.length}条）`);

// 2) 短点射：按住1帧即松（模拟60Hz下点按攻击，两次发送间隔<200ms合并窗口）
guest.send({ t: 'input', shoot: true, mx: 100, my: 100 });
guest.send({ t: 'input', shoot: false, mx: 100, my: 100 }); // 同一合并窗口内按下+松开
await wait(600);
const tapSeen = hostInputs.some((x) => x.shoot);
ok(tapSeen, '合并窗口内的快速点射到达房主（不再被吞）');

// 3) 按住攻击 400ms
guest.send({ t: 'input', shoot: true, mx: 100, my: 100 });
await wait(400);
guest.send({ t: 'input', shoot: false, mx: 100, my: 100 });
await wait(500);
const holdShoot = hostInputs.some((x) => x.shoot);
ok(holdShoot, '按住攻击键到达房主');

console.log('到达序列: ' + hostInputs.map((x) => (x.right ? 'R' : '') + (x.shoot ? 'S' : '') + (x.jump ? 'J' : '') + (x.right === false && !x.shoot ? 'r' : x.shoot === false && !x.right ? 's' : '')).join(','));

host.destroy(); guest.destroy();
process.exit(fail === 0 ? 0 : 1);
