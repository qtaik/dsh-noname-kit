/*
 * RTC 传输层:
 *  - 客人侧 FakeWebSocket(onopen/onmessage 属性风格,对齐 lib.element.ws 的用法)
 *  - 主机侧 HostBridge(.on("message"/"close") 风格,对齐 NodeWS —— lib.init.connection 的入参契约)
 *  - 邀请码编解码(非 trickle:候选收齐后一次交换完整 SDP)
 */
(function() {
	var nnk = window.__nnk__;

	/* ---- unicode 安全的 base64url ---- */
	function bytesToB64(bytes) {
		var bin = "";
		for (var i = 0; i < bytes.length; i++) {
			bin += String.fromCharCode(bytes[i]);
		}
		return btoa(bin);
	}
	function b64ToBytes(b64) {
		var bin = atob(b64);
		var bytes = new Uint8Array(bin.length);
		for (var i = 0; i < bin.length; i++) {
			bytes[i] = bin.charCodeAt(i);
		}
		return bytes;
	}
	function encodeB64Url(str) {
		return bytesToB64(new TextEncoder().encode(str))
			.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
	}
	function decodeB64Url(s) {
		s = s.replace(/-/g, "+").replace(/_/g, "/");
		while (s.length % 4) {
			s += "=";
		}
		return new TextDecoder().decode(b64ToBytes(s));
	}

	/* ---- 邀请码:NNK1.<base64url(json)> ---- */
	function encodeCode(kind, desc, hosts) {
		return "NNK1." + encodeB64Url(JSON.stringify({
			v: 1,
			k: kind,
			sdp: { type: desc.type, sdp: desc.sdp },
			/* 虚拟网卡直连地址随码走(空则不带:旧版收码方看到多余字段也无害) */
			hosts: hosts && hosts.length ? hosts : undefined
		}));
	}
	/* 允许带聊天附文和换行的输入，整段内容只能有一个 NNK1 码。 */
	function decodeCode(str) {
		var clean = String(str || "").replace(/\s+/g, "");
		var all = clean.match(/NNK1\./g);
		if (all && all.length > 1) {
			/* 同时粘贴多张码时无法确定要使用哪一张。 */
			throw new Error("粘贴内容里有 " + all.length + " 个码——请只保留要用的那一个(删掉多余的再粘)");
		}
		var m = /NNK1\.([A-Za-z0-9\-_]+)/.exec(clean);
		if (!m) {
			if (/^[A-HJ-NP-Z2-9]{6}$/.test(clean)) {
				throw new Error("这看起来是 6 位房号——请用「🚪 加入房间」入口;邀请码是 NNK1. 开头的一长串");
			}
			if (clean.indexOf("NNK1") >= 0) {
				throw new Error("码里的 NNK1 段不完整(可能被聊天软件截断)——请让对方重新整段复制一次");
			}
			throw new Error("不是有效的联机助手码(码以 NNK1. 开头;确认复制的是对方的「邀请码」或「回执码」)");
		}
		var data;
		try {
			data = JSON.parse(decodeB64Url(m[1]));
		} catch (e) {
			throw new Error("码内容无法识别(可能被聊天软件截断或改动)——请让对方重新整段复制一次");
		}
		if (!data || data.v !== 1 || !data.sdp || !data.sdp.sdp) {
			throw new Error("码内容无法识别(可能被聊天软件截断或改动)——请让对方重新整段复制一次");
		}
		return data;
	}

	function pcConfig() {
		var stun = nnk.modules.config.get("stunServers") || [];
		// Let ICE gather against the configured STUN destinations together. Keep user overrides.
		var servers = Array.from(new Set(Array.isArray(stun) ? stun : [])).map(function(u) { return { urls: u }; });
		var relay = nnk.modules.network?.iceServer();
		if (relay) servers.push(relay);
		return { iceServers: servers, iceCandidatePoolSize: !relay && servers.length ? 1 : 0 };
	}

	/* 专用 nnk-ping 通道每 2.5 秒发送心跳；结合心跳来包、发送缓冲推进和主通道来包判断活跃度。网络连接状态用于区分主线程繁忙与真实断连；主动关闭前先 stop。 */
	function startPing(channel, onDead, peerTraffic, pcState, onSample, canResume) {
		var sequence = 0, sent = new Map(), echoes = false;
		var stopped = false;
		var lastSeen = Date.now();
		var lastBuffered = null;
		var timer = null;
		var disconnectedSince = 0;
		function stop(dead) {
			if (stopped) {
				return;
			}
			stopped = true;
			sent.clear();
			channel.onmessage = channel.onclose = null;
			if (timer) {
				clearInterval(timer);
			}
			if (dead && onDead) {
				try { onDead(); } catch (e) { /* 回调自行处理 */ }
			}
		}
		timer = setInterval(function() {
			if (stopped) {
				return;
			}
			if (channel.readyState === "closed") {
				stop(true);   /* 通道被关/协商失败=死 */
				return;
			}
			if (channel.readyState !== "open") {
				return;   /* 还没打开,下一拍再看 */
			}
			try {
				var buf = channel.bufferedAmount || 0;
				if (lastBuffered !== null && buf < lastBuffered) {
					lastSeen = Date.now();
				}
				lastBuffered = buf;
			} catch (eB) { /* 读不到就算了 */ }
			var trafficAt = 0;
			var st = null;
			if (pcState) {
				try { st = pcState() || null; } catch (eS) { st = null; }
			}
			if (st !== "disconnected") {
				disconnectedSince = 0;
			} else if (!disconnectedSince) {
				disconnectedSince = Date.now();
			}
			if (peerTraffic) {
				try { trafficAt = peerTraffic() || 0; } catch (eT) { trafficAt = 0; }
			}
			/* JS 流量静默时继续检查 Chromium 维护的 connectionState；SCTP ACK 与 STUN 不依赖对端渲染线程，避免将选将或高延迟期间的忙碌判断为断线。 */
			// Give a seated peer more time to negotiate a replacement before the game's own turn timer expires.
			var grace = st === "disconnected" && canResume?.() ? 12500 : 20000;
			if (Date.now() - Math.max(lastSeen, trafficAt) > grace) {
				if (st === "connected" || st === "new" || st === "connecting") {
					lastSeen = Date.now();   /* 传输层说链路活着:重置计时继续等(对端只是忙) */
					disconnectedSince = 0;
				} else if (st === "disconnected") {
					/* ICE 抖动会自愈,先给一段恢复期;持续断开才当死 */
					if (Date.now() - disconnectedSince > grace) {
						stop(true);
						return;
					}
				} else {
					/* failed/closed/取不到状态(pcState 缺省):维持旧行为,宁可真判死 */
					stop(true);
					return;
				}
			}
			try {
				if (!onSample) channel.send("p");
				else {
					// Old peers send plain "p". Only count missed replies after proving echo support.
					var now = Date.now();
					sent.forEach(function (at, key) {
						if (now - at < 10000) return;
						sent.delete(key);
						if (echoes) onSample(null);
					});
					if (sent.size >= 12 || buf > 65536) return;
					var id = String(++sequence);
					sent.set(id, Date.now());
					channel.send("p:" + id);
				}
			} catch (e2) { /* 下一拍再判 */ }
		}, 2500);
		channel.onmessage = function(event) {
			lastSeen = Date.now();
			var value = event?.data;
			if (stopped || typeof value !== "string" || !/^[pr]:[0-9]{1,12}$/.test(value)) return;
			var id = value.slice(2);
			if (value[0] === "p") {
				try { channel.send("r:" + id); } catch {}
			} else if (onSample && sent.has(id)) {
				echoes = true;
				onSample(lastSeen - sent.get(id));
				sent.delete(id);
			}
		};
		channel.onclose = function() { stop(true); };
		return { stop: function() { stop(false); } };
	}

	/* 非 trickle:等候选收齐(超时兜底,用已收集的候选直接走) */
	function waitGather(pc, signal) {
		return new Promise(function(resolve, reject) {
			if (signal && signal.aborted) { var error = new Error("连接尝试已取消"); error.name = "AbortError"; reject(error); return; }
			if (pc.iceGatheringState === "complete") {
				return resolve();
			}
			var done = false;
			var timer;
			var finish = function() {
				if (!done) {
					done = true;
					clearTimeout(timer);
					pc.removeEventListener("icegatheringstatechange", changed);
					if (signal) signal.removeEventListener("abort", abort);
					resolve();
				}
			};
			var changed = function() {
				if (pc.iceGatheringState === "complete") {
					finish();
				}
			};
			var abort = function() {
				if (done) return;
				done = true;
				clearTimeout(timer);
				pc.removeEventListener("icegatheringstatechange", changed);
				if (signal) signal.removeEventListener("abort", abort);
				var error = new Error("连接尝试已取消"); error.name = "AbortError"; reject(error);
			};
			if (signal && signal.aborted) { abort(); return; }
			pc.addEventListener("icegatheringstatechange", changed);
			if (signal) signal.addEventListener("abort", abort, { once: true });
			// Give an opted-in TURN server the same allocation window as the settings probe.
			var relay = false;
			try {
				relay = pc.getConfiguration?.().iceServers.some(function (s) {
					return [].concat(s.urls).some(function (url) { return /^turns?:/i.test(url); });
				});
			} catch {}
			timer = setTimeout(finish, relay ? 12000 : 8000);
		});
	}

	/*
	 * 客人侧假 WebSocket。引擎在 game.connect 里直接给它挂
	 * onopen/onmessage/onerror/onclose,所以消息通道必须支持
	 * "接线前先缓冲、接线后回放"——否则主机握手首条 ["opened"]
	 * 会在引擎接管前到达而丢失。
	 */
	function FakeWebSocket(channel,options) {
		var self = this;
		this.channel = channel;
		this.onopen = null;
		this.onmessage = null;
		this.onerror = null;
		this.onclose = null;
		this._buffer = [];
		this._upHooks = [];
		this._downHooks = [];
		this._open = false;
		this._lastIn = 0;   /* 主通道最近来包时刻:心跳判死的兜底证据(见 startPing) */
		channel.onopen = function() {
			if (self._disposed) return;
			self._open = true;
			self._upHooks.forEach(function(f) { f(); });
			if (self.onopen) {
				self.onopen();
			}
		};
		channel.onmessage = function(e) {
			if (self._disposed) return;
			self._lastIn = Date.now();
			if (nnk.modules.consent && nnk.modules.consent.handle(self, e.data)) return;
			if (nnk.modules.batch && nnk.modules.batch.handle(self, e.data)) return;
            if (nnk.modules.manifest && nnk.modules.manifest.handle(self, e.data)) return;
			if (self.onmessage) {
				self.onmessage({ data: e.data });
			} else {
				self._buffer.push(e.data);
			}
		};
		channel.onerror = function(e) {
			if (self._disposed) return;
			if (self.onerror) {
				self.onerror(e);
			}
		};
		channel.onclose = function() {
			if (self._closed || self._disposed) return;
			self._closed = true;
			var onclose = self.onclose;
			self._open = false;
			self._downHooks.slice().forEach(function(f) { try { f(); } catch (error) { console.error("[联机助手] 客人关闭监听失败", error); } });
			if (onclose) {
				onclose.call(self);
			}
		};
		this._ownedChannelCallbacks = { onopen: channel.onopen, onmessage: channel.onmessage, onerror: channel.onerror, onclose: channel.onclose };
		if (nnk.modules.consent) nnk.modules.consent.attach(self, "guest");
        if (nnk.modules.manifest) nnk.modules.manifest.attach(self, "guest", options);
	}
	FakeWebSocket.prototype.onUp = function(fn) { this._upHooks.push(fn); };
	FakeWebSocket.prototype.onDown = function(fn) { this._downHooks.push(fn); };
	FakeWebSocket.prototype.isOpen = function() { return this._open; };
	/* 原生客机加载模式后会检查 ws.readyState === WebSocket.OPEN 再确认入座。 */
	var socketStates = { connecting: 0, open: 1, closing: 2, closed: 3 };
	Object.defineProperty(FakeWebSocket.prototype, "readyState", {
		get: function() { return this._closed ? socketStates.closed : socketStates[this.channel.readyState]; }
	});
	FakeWebSocket.prototype.replay = function() {
		var self = this;
		var buf = this._buffer;
		this._buffer = [];
		buf.forEach(function(d) {
			if (self.onmessage) {
				self.onmessage({ data: d });
			} else {
				self._buffer.push(d);
			}
		});
	};
	FakeWebSocket.prototype.send = function(data) {
		if (this._disposed || this._closed) return;
		if (this.channel.readyState === "open") {
			this.channel.send(data);
		}
	};
	FakeWebSocket.prototype.close = function() {
		if (nnk.modules.manifest) nnk.modules.manifest.detach(this);
		try { this.channel.close(); } catch (e) { /* 已关 */ }
	};
	/* 释放尝试资源;正常引擎 close 回调由当前 owner 明确交付。 */
	FakeWebSocket.prototype.dispose = function() {
		if (this._disposed) return;
		this._disposed = true;
		this._closed = true;
		if (nnk.modules.manifest) nnk.modules.manifest.detach(this);
		if (nnk.modules.consent) nnk.modules.consent.detach(this);
		this._open = false;
		this._buffer = []; this._upHooks = []; this._downHooks = [];
		this.onopen = this.onmessage = this.onerror = this.onclose = null;
		releaseFacadeCallbacks(this);
		this.close();
	};
	function releaseFacadeCallbacks(socket) {
		var owned = socket._ownedChannelCallbacks || {};
		Object.keys(owned).forEach(function(name) { if (socket.channel[name] === owned[name]) socket.channel[name] = null; });
		socket._ownedChannelCallbacks = null;
	}

	/*
	 * 主机侧桥:lib.init.connection(ws) 要求 ws 具备
	 * send/close/on(type,func),与引擎自带 NodeWS 同款接口。
	 * onDown 额外提供"连接断开"钩子:引擎会通过 on("close") 覆盖 onclose,
	 * 所以扩展自己的清理逻辑必须走钩子列表,不能占用 onclose 槽位。
	 */
	function HostBridge(channel,options) {
		var self = this;
		this.channel = channel;
		/* 通道实例的唯一代号:label 两端都叫 "nnk-link"(RTCDataChannel 协议名),
		 * 做定向发送/回执归属必须用实例级 id */
		this.bridgeId = "b" + (++HOST_BRIDGE_SEQ);
		this._downHooks = [];
		channel.onmessage = function(e) {
			if (self._closed) return;
			if (nnk.modules.consent && nnk.modules.consent.handle(self, e.data)) return;
			if (nnk.modules.batch && nnk.modules.batch.handle(self, e.data)) return;
            if (nnk.modules.manifest && nnk.modules.manifest.handle(self, e.data)) return;
			if (self.onmessage) {
				self.onmessage(e.data);
			}
		};
		channel.onclose = function() {
			if (self._closed) return;
			self._closed = true;
			var engineClose = self.onclose;
			self._downHooks.slice().forEach(function(f) { try { f(); } catch (e) { /* 继续原生收尾 */ } });
			if (engineClose) engineClose.call(self);
		};
		channel.onerror = function() { /* 引擎侧无对应处理,忽略 */ };
		this._ownedChannelCallbacks = { onmessage: channel.onmessage, onerror: channel.onerror, onclose: channel.onclose };
		if (nnk.modules.consent) nnk.modules.consent.attach(self, "host");
        if (nnk.modules.manifest) nnk.modules.manifest.attach(self, "host", options);
	}
	var HOST_BRIDGE_SEQ = 0;
	HostBridge.prototype.send = function(data) {
		if (this._disposed || this._closed) return;
		if (this.channel.readyState === "open") {
			this.channel.send(data);
		}
	};
	HostBridge.prototype.close = function() {
		if (nnk.modules.manifest) nnk.modules.manifest.detach(this);
		try { this.channel.close(); } catch (e) { /* 已关 */ }
	};
	/* Retire a per-document facade without closing its channel or transport.
	 * A normal legacy close still uses close() above; endpoint retirement owns
	 * only these NNK registrations and callback properties. */
	HostBridge.prototype.dispose = function() {
		if (this._disposed) return;
		this._disposed = true;
		this._closed = true;
		if (nnk.modules.manifest) nnk.modules.manifest.detach(this);
		if (nnk.modules.consent) nnk.modules.consent.detach(this);
		this._downHooks = [];
		this.onopen = this.onmessage = this.onerror = this.onclose = null;
		releaseFacadeCallbacks(this);
	};
	HostBridge.prototype.on = function(type, func) {
		this["on" + type] = func;
	};
	HostBridge.prototype.onDown = function(fn) {
		this._downHooks.push(fn);
	};

	// 虚拟组网和公网 IPv6 只提供额外的 ICE 候选，实际可达性由通道握手确认。
	var VIRTUAL_NIC_RE = /easytier|easy[ _-]tier|^et[_-]|radmin|zerotier|hamachi|tailscale|vpn|虚拟|tap|tun|wireguard/i;
	function isGlobalV6(addr) {
		if (!/^[23][\da-f]{3}:[\da-f:]{2,34}$/i.test(addr)) return false;
		var sides = addr.split("::");
		var parts = sides.flatMap(function (side) { return side ? side.split(":") : []; });
		return parts.every(function (s) { return /^[\da-f]{1,4}$/i.test(s); }) &&
			(sides.length === 1 && parts.length === 8 || sides.length === 2 && parts.length < 8);
	}
	function isUsableV4(ip) {
		var parts = ip.split(".");
		return parts.length === 4 && parts.every(function (s) { return /^(0|[1-9]\d{0,2})$/.test(s) && +s < 256; }) &&
			+parts[0] > 0 && +parts[0] < 224 && +parts[0] !== 127 && !ip.startsWith("169.254.");
	}
	function virtualIpsFrom(ifaces, extra) {
		var out = [];
		var seen = {};
		function push(ip) {
			if (typeof ip !== "string") return;
			if (isGlobalV6(ip)) ip = "[" + ip + "]";
			if (!isUsableV4(ip) && !(ip[0] === "[" && ip.endsWith("]") && isGlobalV6(ip.slice(1, -1)))) return;
			if (!seen[ip]) {
				seen[ip] = true;
				out.push(ip);
			}
		}
		for (var name in (ifaces || {})) {
			var list = ifaces[name] || [];
			var isVirtual = VIRTUAL_NIC_RE.test(name);
			for (var i = 0; i < list.length; i++) {
				var a = list[i];
				if (!a || a.internal) {
					continue;
				}
				var isV4 = a.family === "IPv4" || a.family === 4;
				var isV6 = a.family === "IPv6" || a.family === 6;
				if (isV4) {
					if (isVirtual || /^(25|26)\./.test(a.address)) {
						push(a.address);
					}
				} else if (isV6 && isGlobalV6(String(a.address).split("%")[0])) {
					push("[" + String(a.address).split("%")[0] + "]");
				}
			}
		}
		(extra || []).forEach(push);
		return out;
	}
	var virtualIpsCache = { at: 0, list: null };
	function virtualIps(refresh) {
		// 心跳复用最近的枚举结果。手动检测和建立新连接时立即读取刚切换的网卡。
		if (!refresh && virtualIpsCache.list && Date.now() - virtualIpsCache.at < 5000) {
			return virtualIpsCache.list;
		}
		var ifaces = null;
		try {
			if (typeof require === "function") {
				ifaces = require("os").networkInterfaces();
			}
		} catch (e) { /* 无 node 环境:只认手动列表 */ }
		var extra = [];
		try {
			extra = nnk.modules.config.get("virtualIps") || [];
		} catch (e2) { /* 配置不可用 */ }
		var out = virtualIpsFrom(ifaces, extra);
		virtualIpsCache = { at: Date.now(), list: out };
		return out;
	}
	// 地址已出现在 SDP 时 ICE 会直接使用它。仅给被 mDNS 隐去的 UDP 端口补地址。
	function hostPortsFromSdp(sdp, maskedOnly) {
		var re = /candidate:\S+\s+\d+\s+udp\s+\d+\s+(\S+)\s+(\d+)\s+typ host\b/gi;
		var ports = new Set(), m;
		while ((m = re.exec(String(sdp || "")))) {
			if (maskedOnly && !/\.local\.?$/i.test(m[1])) continue;
			if (+m[2] > 0 && +m[2] <= 65535) ports.add(m[2]);
		}
		return Array.from(ports);
	}
	function directHosts(pc, refresh = true) {
		var ports = hostPortsFromSdp(pc.localDescription?.sdp, true);
		if (!ports.length) return [];
		var ips = virtualIps(refresh), v6 = ips.filter(ip => ip[0] === "["), v4 = ips.filter(ip => ip[0] !== "[");
		// 交替尝试不同端口和网卡，防止同一网卡占满全部候选。
		var out = [];
		for (var round = 0; round < Math.max(v6.length, v4.length); round++) {
			for (var i = 0; i < ports.length; i++) {
				for (var family of [v6, v4]) {
					if (round >= family.length) continue;
					out.push(family[(i + round) % family.length] + ":" + ports[i]);
					if (out.length === 12) return out;
				}
			}
		}
		return out;
	}
	/* 设置远端 SDP 后，至多尝试注入 12 条直连候选。单条无效时继续处理其余条目。 */
	function addInjected(pc, hosts) {
		var n = 0;
		if (!Array.isArray(hosts)) return 0;
		var mid = /^a=mid:([^\s]+)/m.exec(pc.remoteDescription?.sdp || "")?.[1] || "0";
		hosts.slice(0, 12).forEach(function(h) {
			if (typeof h !== "string" || h.length > 64) return;
			/* 两种形态:IPv4「1.2.3.4:5678」与 IPv6「[2001:db8::1]:5678」 */
			var str = String(h);
			var ip = "";
			var port = "";
			var m6 = /^\[([0-9A-Fa-f:]+)\]:(\d+)$/.exec(str);
			if (m6) {
				/* 只接收 2xxx/3xxx 开头的公网 IPv6；与发送侧一样跳过回环、链路本地和 ULA 地址。 */
				if (isGlobalV6(m6[1])) {
					ip = "[" + m6[1] + "]";
					port = m6[2];
				}
			} else {
				var sp = str.split(":");
				if (sp.length === 2 && isUsableV4(sp[0]) && /^\d+$/.test(sp[1])) {
					ip = sp[0];
					port = sp[1];
				}
			}
			if (!ip || !port || Number(port) < 1 || Number(port) > 65535) {
				return;
			}
			try {
				/* 注入候选使用优先级 1，让 ICE 优先尝试原生局域网和公网候选。 */
				var p = pc.addIceCandidate({
					/* SDP candidate 行里的 IPv6 不带方括号(裸地址,冒号分隔) */
					candidate: "candidate:1 1 udp 1 " + ip.replace(/^\[|\]$/g, "") + " " + port + " typ host",
					sdpMid: mid,
					sdpMLineIndex: 0
				});
				if (p && p.catch) {
					p.catch(function() { /* 单条被拒不影响其他候选 */ });
				}
				n++;
			} catch (e) { /* 忽略单条失败 */ }
		});
		return n;
	}

	// A selected candidate pair belongs to one PC. Never combine observations from different players.
	var monitors = new Map();
	function selectedPath(stats) {
		var selected = null, candidates = [];
		stats.forEach(function (row) {
			if (row.type === "transport" && row.selectedCandidatePairId) selected = stats.get(row.selectedCandidatePairId);
			if (row.type === "candidate-pair" && row.state === "succeeded") candidates.push(row);
		});
		var nominated = candidates.filter(function (row) { return row.nominated; });
		var pair = selected || candidates.find(function (row) { return row.selected === true; }) ||
			(nominated.length === 1 ? nominated[0] : null);
		if (!pair || pair.state !== "succeeded") return null;
		var remote = stats.get(pair.remoteCandidateId), local = stats.get(pair.localCandidateId);
		if (!remote || !local) return null;
		var types = [local.candidateType, remote.candidateType];
		var kind = types.includes("relay") ? "relay" : types.includes("srflx") || types.includes("prflx") ? "p2p" :
			types.every(function (t) { return t === "host"; }) ? "direct" : "unknown";
		var rtt = pair.currentRoundTripTime;
		var a = local.address || local.ip, b = remote.address || remote.ip;
		var route = "";
		if (kind !== "relay" && kind !== "unknown") {
			if (isGlobalV6(a) && isGlobalV6(b)) route = "ipv6";
			else if (kind === "direct" && a && isUsableV4(a) && virtualIps().includes(a)) route = "adapter";
		}
		return { kind: kind, route: route, injected: kind === "direct" && remote.priority === 1,
			protocol: ["tcp","udp"].includes(local.protocol) ? local.protocol : "",
			rtt: Number.isFinite(rtt) && rtt >= 0 ? Math.round(rtt * 1000) : null };
	}

	function trackPc(pc) {
		if (!pc || typeof pc.getStats !== "function" || monitors.has(pc)) return;
		var record = { path: null, at: 0, samples: [], pending: false };
		monitors.set(pc, record);
		async function read() {
			if (record.pending || pc.connectionState === "closed") return;
			record.pending = true;
			try {
				var stats = await pc.getStats();
				if (monitors.get(pc) !== record) return;
				record.path = selectedPath(stats);
				record.at = Date.now();
			} catch (error) { /* Measurements must not interrupt the game channel. */ }
			finally { record.pending = false; }
		}
		record.timer = setInterval(read, 5000);
		read();
	}
	function stopTracking(pc) {
		var record = monitors.get(pc);
		if (!record) return;
		clearInterval(record.timer);
		monitors.delete(pc);
	}
	function recordRtt(pc, ms) {
		var record = monitors.get(pc);
		if (!record || ms !== null && (!Number.isFinite(ms) || ms < 0 || ms > 30000)) return;
		record.samples.push({ at: Date.now(), ms: ms === null ? null : Math.round(ms) });
		if (record.samples.length > 6) record.samples.shift();
	}
	function currentLink(pc) {
		// Older clients have one line for the whole room. Only populate it for a single connection.
		if (pc === undefined && monitors.size === 1) pc = monitors.keys().next().value;
		var record = monitors.get(pc);
		if (!record || pc.connectionState === "closed") return null;
		var now = Date.now(), live = now - record.at <= 15000 ? record.path : null;
		var recent = record.samples.filter(function (s) { return now - s.at <= 15000; }).map(function (s) { return s.ms; });
		if (!live && !recent.length) return null;
		var received = recent.filter(Number.isFinite);
		return { kind: live?.kind || "unknown", route: live?.route || "", protocol: live?.protocol || "", injected: !!live?.injected,
			rtt: received.length ? received[received.length - 1] : recent.length ? null : live?.rtt ?? null,
			timeouts: recent.length - received.length,
			variation: received.length >= 3 ? Math.max(...received) - Math.min(...received) : null };
	}

	nnk.modules.rtc = {
		/* encodeB64Url/decodeB64Url 仅服务上方编解码,不对外导出 */
		encodeCode: encodeCode,
		decodeCode: decodeCode,
		pcConfig: pcConfig,
		roomIce: true,
		mappingHint: function () {
			var result = nnk.modules.networkCheck?.view()?.local;
			return result && Date.now() - result.at < 180000 ? result.mapping : "unknown";
		},
		waitGather: waitGather,
		startPing: startPing,
		FakeWebSocket: FakeWebSocket,
		HostBridge: HostBridge,
		/* 虚拟网卡直连:directHosts/addInjected 供两道门收发,纯函数供单测 */
		directHosts: directHosts,
		addInjected: addInjected,
		virtualIpsFrom: virtualIpsFrom,
		virtualIps: virtualIps,   /* 工坊面板状态行用(检测到哪些虚拟网卡地址) */
		hostPortsFromSdp: hostPortsFromSdp,
		selectedPath: selectedPath,
		trackPc: trackPc,
		recordRtt: recordRtt,
		currentLink: currentLink,  /* 工坊「内核卡」显示用;15 秒无观测返回 null */
		stopTracking: stopTracking
	};
})();
