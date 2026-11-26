import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';

export class OpenFreebudsClient {
    constructor(port = 19823) {
        this._port = port;
        this._session = new Soup.Session();
        this._session.timeout = 2; // 2s timeout
    }

    async callRpc(method, args = [], kwargs = {}) {
        const uri = GLib.Uri.parse(`http://127.0.0.1:${this._port}/__rpc__/${method}`, GLib.UriFlags.NONE);
        const msg = new Soup.Message({
            method: 'POST',
            uri,
        });

        const reqJson = JSON.stringify({ args, kwargs });
        const bytes = new GLib.Bytes(reqJson);
        msg.set_request_body_from_bytes('application/json', bytes);

        return new Promise((resolve, reject) => {
            this._session.send_and_read_async(msg, GLib.PRIORITY_DEFAULT, null, (session, res) => {
                try {
                    const responseBytes = session.send_and_read_finish(res);
                    const status = msg.get_status();
                    if (status !== 200) {
                        reject(new Error(`RPC error: HTTP ${status}`));
                        return;
                    }
                    const text = new TextDecoder('utf-8').decode(responseBytes.get_data());
                    const data = JSON.parse(text);
                    resolve(data);
                } catch (err) {
                    reject(err);
                }
            });
        });
    }

    async getState() {
        return this.callRpc('get_state');
    }

    async getDeviceTags() {
        return this.callRpc('get_device_tags');
    }

    async getAllProperties() {
        return this.callRpc('get_property', [null, null]);
    }

    async setProperty(group, prop, value) {
        return this.callRpc('set_property', [group, prop, value]);
    }

    async runShortcut(name) {
        return this.callRpc('run_shortcut', [name]);
    }
}
