/* 房号信令通过公共 MQTT broker 交换 AES-GCM 加密载荷。主题使用房号的 FNV-1a 指纹，不包含房号明文；密钥为 SHA-256("nnk-room|<房号>")。host 主题发布 retained 心跳，offer 提交客人 SDP，answer/<guestId> 定向回应。ICE 候选随完整 SDP 一次性交换。六位房号及其指纹可被枚举，房号须由双方私下交换。 */
(function() {
	var nnk = window.__nnk__;

	var b64url = function(bytes) {
		var bin = "";
		for (var i = 0; i < bytes.length; i++) {
			bin += String.fromCharCode(bytes[i]);
		}
		return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
	};
	var unb64url = function(s) {
		s = String(s || "").replace(/-/g, "+").replace(/_/g, "/");
		while (s.length % 4) {
			s += "=";
		}
		var bin = atob(s);
		var bytes = new Uint8Array(bin.length);
		for (var i = 0; i < bin.length; i++) {
			bytes[i] = bin.charCodeAt(i);
		}
		return bytes;
	};

	async function deriveKey(code) {
		var raw = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("nnk-room|" + code));
		return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
	}

	async function seal(key, obj) {
		var iv = crypto.getRandomValues(new Uint8Array(12));
		var data = new TextEncoder().encode(JSON.stringify(obj));
		var ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, key, data));
		var bytes = new Uint8Array(iv.length + ct.length);
		bytes.set(iv);
		bytes.set(ct, iv.length);
		return b64url(bytes);
	}

	async function unseal(key, text) {
		var bytes = unb64url(text);
		var iv = bytes.subarray(0, 12);
		var pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: iv }, key, bytes.subarray(12));
		return JSON.parse(new TextDecoder().decode(pt));
	}

	function randomId() {
		var bytes = new Uint8Array(6);
		crypto.getRandomValues(bytes);
		var s = "";
		for (var i = 0; i < bytes.length; i++) {
			s += (bytes[i] % 36).toString(36);
		}
		return s;
	}

	/* 连接 broker 并订阅主题，解密成功后调用消息回调；返回 publish 与 end，publish 自动加密。连接失败标记 nnkSignal，使重试循环区分信令故障与房主不在线。 */
	function signalFailure(err) {
		var e2 = err instanceof Error ? err : new Error(String(err || "信令失败"));
		try { e2.nnkSignal = true; } catch (e3) { /* 极端情况(冻结对象):不强求 */ }
		return e2;
	}
	function cancelled() { var error = new Error("信令会话已取消"); error.name = "AbortError"; return error; }
	// Each broker has independent subscriptions. A backup is only used when explicitly configured.
	async function openRoomSession(code, role, topics, onMessage, signal, traceHook) {
		var primary = nnk.modules.config.get("mqttUrl") || "wss://broker.emqx.io:8084/mqtt";
		var backup = nnk.modules.network?.backupUrl();
		if (!backup || backup === primary) return openBroker(primary, code, role, topics, onMessage, signal, traceHook);
		var urls = [primary, backup], slots = [null, null], timers = [], closed = false;
		var controller = new AbortController();
		function end() {
			if (closed) return;
			closed = true;
			signal?.removeEventListener("abort", end);
			timers.forEach(clearTimeout);
			controller.abort();
			slots.forEach(function (s) { s?.end(); });
		}
		if (signal?.aborted) throw cancelled();
		signal?.addEventListener("abort", end, { once: true });
		var pool = {
			end: end,
			status: function () {
				var paths = slots.map(function (s) { return s?.pathState() || "offline"; });
				return { primary: paths[0], backup: paths[1] };
			},
			publish: async function (topic, value, retained, pending) {
				if (closed || pending?.aborted) throw cancelled();
				var live = slots.filter(function (s) { return s?.ready(); });
				if (!live.length) return;
				await Promise.any(live.map(function (s) { return s.publish(topic, value, retained, pending); }));
			},
			publishRaw: function (topic, payload, retained) {
				slots.forEach(function (s) { if (s?.ready()) s.publishRaw(topic, payload, retained); });
			}
		};
		async function open(index) {
			try {
				var s = await openBroker(urls[index], code, role, topics, onMessage, controller.signal, traceHook);
				if (closed) { s.end(); throw cancelled(); }
				slots[index] = s;
				s.onReady = function () { pool.onReady?.(); };
				pool.onReady?.();
			} catch (error) {
				if (!closed) timers[index] = setTimeout(function () { open(index).catch(function () {}); }, 5000);
				throw error;
			}
		}
		try {
			await Promise.any([open(0), open(1)]);
			if (closed) throw cancelled();
			return pool;
		} catch (error) {
			end();
			if (signal?.aborted) throw cancelled();
			throw signalFailure(Error("主、备用信令均未连通，请检查服务器设置或改用邀请码"));
		}
	}

	async function openBroker(cfgUrl, code, role, topics, onMessage, signal, traceHook) {
		/* Optional operation-owned evidence hook. It cannot alter the protocol,
		 * encryption, client configuration or another session's listeners. */
		function trace(type, detail) {
			if (typeof traceHook !== "function") return;
			try {
				var evidence = JSON.parse(JSON.stringify(Object.assign({ at: Date.now(), type: type, role: role }, detail || {})));
				var returned = traceHook(evidence);
				if (returned && typeof returned.then === "function") Promise.resolve(returned).catch(function(error) {
					console.error("[联机助手] 信令记录回调失败:", type, error);
				});
			}
			catch (error) { console.error("[联机助手] 信令记录回调失败:", type, error); }
		}
		if (signal && signal.aborted) throw cancelled();
		if (!window.mqtt) {
			throw signalFailure(new Error("MQTT 库未加载(房号信令不可用),请改用邀请码方式"));
		}
		var key = await deriveKey(code);
		if (signal && signal.aborted) throw cancelled();
		trace("key-derived", { roomHash: api.roomHash(code), algorithm: "AES-GCM", keyDerivation: "SHA-256(nnk-room|code)", mqttUrl: cfgUrl });
		return await new Promise(function(resolve, reject) {
			var settled = false;
			var closed = false;
			var subscribed = false, generation = 0, since = 0, lastEcho = 0, sentHeartbeats = [], retryTimer;
			var presence = role === "host" && topics.includes(api.roomTopic(code, "host"));
			function pathState() {
				if (closed || !subscribed) return "offline";
				if (!presence) return "online";
				if (!lastEcho) return Date.now() - since < 15000 ? "checking" : "delayed";
				return Date.now() - lastEcho < 15000 ? "online" : "delayed";
			}
			var timer;
			var client;
			try {
				client = window.mqtt.connect(cfgUrl, {
					clientId: "nnk2-" + role + "-" + randomId(),
					keepalive: 30,
					reconnectPeriod: 4000,
					resubscribe: false,
					queueQoSZero: false,
					/* 单次 broker 连接超时为 6 秒，失败后交由每 4 秒检查的自动重试循环继续处理。 */
					connectTimeout: 6000,
					clean: true
				});
			} catch (err) {
				reject(signalFailure(err));
				return;
			}
			var session = {
				ready: function () { return subscribed && !closed; },
				pathState: pathState,
				status: function () { return { primary: pathState() }; },
				publish: async function(topic, obj, retained, attemptSignal) {
					// 房主的会话由多人共用，单个客机退出时不再发送仍在加密的应答。
					if (closed || attemptSignal && attemptSignal.aborted) throw cancelled();
					if (!subscribed) return;
					var epoch = generation;
					var payload = await seal(key, obj);
					if (closed || attemptSignal && attemptSignal.aborted) throw cancelled();
					if (!subscribed || epoch !== generation) return;
					if (presence && retained) {
						sentHeartbeats.push(payload);
						if (sentHeartbeats.length > 3) sentHeartbeats.shift();
					}
					trace("publish-encrypted", { topic: topic, plaintext: obj, ciphertext: payload, retained: Boolean(retained) });
					client.publish(topic, payload, { qos: 0, retain: Boolean(retained) });
					trace("publish-submitted", { topic: topic, ciphertext: payload, retained: Boolean(retained), qos: 0, brokerAcknowledged: false });
				},
				/* 原样发布(不清空 retained 心跳时用空载荷) */
				publishRaw: function(topic, payload, retained) {
					if (closed || !subscribed) return;
					client.publish(topic, payload, { qos: 0, retain: Boolean(retained) });
					trace("publish-raw-submitted", { topic: topic, payload: payload, retained: Boolean(retained), qos: 0, brokerAcknowledged: false });
				},
				end: function() {
					if (closed) return;
					closed = true;
					clearTimeout(timer);
					clearTimeout(retryTimer);
					if (signal) signal.removeEventListener("abort", session.end);
					client.removeListener("connect", connected);
					client.removeListener("message", message);
					client.removeListener("error", failed);
					client.removeListener("close", disconnected);
					client.removeListener("offline", disconnected);
					trace("session-close-requested", { settled: settled, ownListenersRemoved: ["connect", "message", "error", "close", "offline"], closeMethod: "client.end(true)", brokerFlushAcknowledged: false });
					try { client.end(true); } catch (e) { /* 忽略 */ }
					if (!settled) { settled = true; reject(cancelled()); }
				}
			};
			function disconnected() {
				clearTimeout(retryTimer);
				generation++;
				subscribed = false;
				lastEcho = 0;
				sentHeartbeats.length = 0;
			}
			// A WebSocket may stay open even when the broker has forgotten our subscriptions.
			function watchEcho() {
				if (!presence) return;
				clearTimeout(retryTimer);
				retryTimer = setTimeout(function () {
					if (subscribed && !closed) subscribe(true);
				}, 30000);
			}
			function connected() { subscribe(false); }
			function subscribe(refresh) {
				if (closed) return;
				disconnected();
				var epoch = generation;
				trace(refresh ? "mqtt-refresh" : "mqtt-connected", { mqttUrl: cfgUrl, topics: topics.slice() });
				function retrySubscription() {
					if (closed || generation !== epoch || subscribed) return;
					// Ignore late SUBACKs. Do not spin when a server repeatedly refuses a topic.
					disconnected();
					retryTimer = setTimeout(function () {
						if (!closed) client.reconnect();
					}, 4000);
				}
				if (settled) retryTimer = setTimeout(retrySubscription, 7000);
				function acknowledged(error, grants) {
					if (closed || generation !== epoch || subscribed) return;
					clearTimeout(retryTimer);
					if (error || !Array.isArray(grants) || grants.length !== topics.length ||
						grants.some(function (g) { return !g || !(g.qos >= 0 && g.qos <= 2); })) {
						if (!settled) failed(Error("信令订阅未确认"));
						else retrySubscription();
						return;
					}
					subscribed = true;
					since = Date.now();
					watchEcho();
					if (settled) { session.onReady?.(); return; }
					settled = true;
					clearTimeout(timer);
					resolve(session);
				}
				if (!topics.length) acknowledged(null, []);
				else try { client.subscribe(topics.slice(), { qos: 0 }, acknowledged); }
				catch (error) { acknowledged(error); }
			}
			function message(topic, payload, packet) {
				if (closed || !subscribed) return;
				var originalCiphertext = String(payload);
				if (originalCiphertext.length > 131072) return;
				if (presence && topic === api.roomTopic(code, "host")) {
					var match = sentHeartbeats.indexOf(originalCiphertext);
					if (match >= 0) {
						lastEcho = Date.now();
						watchEcho();
						sentHeartbeats.splice(0, match + 1);
					}
					return;
				}
				var epoch = generation;
				trace("ciphertext-received", { topic: topic, ciphertext: originalCiphertext });
				/* 等待异步 unseal 完成，再将解密对象交给回调，保证调用方能读取 guestId 与 sdp。 */
				unseal(key, originalCiphertext).then(function(msg) {
					if (closed || epoch !== generation) { trace("decryption-result-after-closed", { topic: topic }); return; }
					trace("decrypted-received", { topic: topic, ciphertext: originalCiphertext, plaintext: msg });
					try {
						onMessage(topic, msg, { retained: !!packet?.retain });
					} catch (err) {
						console.error("[联机助手] 信令消息处理失败: " + topic, err);
					}
				}).catch(function(error) {
					trace("decrypt-rejected", { topic: topic, ciphertext: originalCiphertext, error: String(error) });
					/* 解不开的载荷=别的房号/别的用途,静默忽略 */
				});
			}
			function failed(err) {
				trace("mqtt-error", { error: String(err), settled: settled, closed: closed });
				if (!settled) {
					settled = true;
					session.end();
					reject(signalFailure(new Error("信令服务器连不上: " + ((err && err.message) || err))));
				}
			}
			client.on("connect", connected);
			client.on("close", disconnected);
			client.on("offline", disconnected);
			client.on("message", message);
			client.on("error", failed);
			if (signal) signal.addEventListener("abort", session.end, { once: true });
			if (signal && signal.aborted) { session.end(); return; }
			timer = setTimeout(function() {
				if (!settled) {
					settled = true;
					session.end();
					/* 这里等待的是本机信令连接。超时可提示用户改用邀请码。 */
					reject(signalFailure(new Error("信令服务器连不上或响应太慢(公共服务器偶发抽风;反复失败可让房主发一张邀请码,从另一道门进)")));
				}
			}, 7000);
		});
	}

	var api = {
		/* 邀请码连接的座位恢复只交换密文，不连接房号服务器。 */
		encodeResume: async function(secret, value) {
			return "NNKR1." + await seal(await deriveKey("seat|" + secret), value);
		},
		decodeResume: async function(secret, code) {
			if (typeof code !== "string" || !/^NNKR1\.[A-Za-z0-9_-]{40,100000}$/.test(code)) throw Error("无效的恢复码");
			return unseal(await deriveKey("seat|" + secret), code.slice(6));
		},
		randomId: randomId,
		/* 房号经 FNV-1a 生成定宽 7 位 base36 主题前缀。 */
		roomHash: function(code) {
			var h = 0x811c9dc5;
			var str = String(code || "");
			for (var i = 0; i < str.length; i++) {
				h ^= str.charCodeAt(i);
				h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
			}
			var out = h.toString(36);
			while (out.length < 7) {
				out = "0" + out;
			}
			return out;
		},
		roomTopic: function(code, leaf) {
			return "nnk2/room/" + api.roomHash(code) + (leaf ? "/" + leaf : "");
		},
		openRoomSession: openRoomSession
	};

	nnk.modules.signaling = api;
})();
