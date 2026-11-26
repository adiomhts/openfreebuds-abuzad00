import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as QuickSettings from 'resource:///org/gnome/shell/ui/quickSettings.js';

import { OpenFreebudsClient } from './client.js';

const STATE_STOPPED = 0;
const STATE_DISCONNECTED = 1;
const STATE_CONNECTED = 3;

const ANC_MODES = [
    { id: 'normal', name: 'Off', shortName: 'Off', icon: 'anc_off_white.png' },
    { id: 'cancellation', name: 'Noise Cancelling', shortName: 'ANC', icon: 'anc_on_white.png' },
    { id: 'awareness', name: 'Awareness', shortName: 'Awareness', icon: 'anc_awr_white.png' },
];

const ANC_LEVELS = [
    { id: 'comfort', name: 'Cosy' },
    { id: 'normal', name: 'General' },
    { id: 'ultra', name: 'Ultra' },
    { id: 'dynamic', name: 'Dynamic' },
];

const EQ_PRESETS = [
    { id: 'equalizer_preset_default', name: 'Default' },
    { id: 'equalizer_preset_hardbass', name: 'Bass-boost' },
    { id: 'equalizer_preset_treble', name: 'Treble-boost' },
    { id: 'equalizer_preset_voices', name: 'Voices' },
];

const FreeBudsToggle = GObject.registerClass(
class FreeBudsToggle extends QuickSettings.QuickMenuToggle {
    _init(extension) {
        super._init({
            title: 'FreeBuds',
            subtitle: 'Off',
            icon_name: 'audio-headphones-symbolic',
            toggle_mode: false,
        });

        this._extension = extension;
        this._settings = extension.getSettings();
        this._assetsPath = `${extension.path}/assets`;
        this._client = new OpenFreebudsClient();

        this._currentMode = 'normal';
        this._currentLevel = 'ultra';
        this._currentSqp = 'sqp_connectivity';
        this._currentEq = 'equalizer_preset_default';
        this._deviceName = 'FreeBuds';

        this.visible = false;

        this._buildMenu();
        this._applyAppearanceSettings();

        // Settings change listener
        this._settingsSignals = [
            this._settings.connect('changed', (settings, key) => {
                this._onSettingsChanged(key);
            }),
        ];

        // Click on the main toggle button
        this.connect('clicked', () => {
            const action = this._settings.get_string('quick-toggle-action');
            if (action === 'open-menu')
                this.menu.open();
            else
                this._cycleAncMode();
        });

        // Polling timer
        this._startPolling();

        this.menu.connect('open-state-changed', (m, isOpen) => {
            if (isOpen)
                this._pollStatus();
        });

        this._pollStatus();
    }

    _startPolling() {
        if (this._timeoutId) {
            GLib.source_remove(this._timeoutId);
            this._timeoutId = null;
        }

        const interval = Math.max(1, this._settings.get_int('poll-interval'));
        this._timeoutId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, interval, () => {
            this._pollStatus();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _buildMenu() {
        // 1. Header with device title and Settings button
        this.menu.setHeader('audio-headphones-symbolic', this._deviceName, 'Huawei FreeBuds');

        const settingsIcon = new St.Icon({
            gicon: Gio.FileIcon.new(Gio.File.new_for_path(`${this._assetsPath}/settings_white.png`)),
            icon_size: 18,
        });
        this._settingsBtn = new St.Button({
            style_class: 'ofb-settings-btn icon-button',
            can_focus: true,
            child: settingsIcon,
        });
        this._settingsBtn.connect('clicked', () => {
            this._client.runShortcut('show_main_window').catch(() => {});
        });
        this.menu.addHeaderSuffix(this._settingsBtn);

        // 2. Battery status box - spans the full width of submenu
        this._batteryItem = new PopupMenu.PopupBaseMenuItem({
            reactive: false,
            can_focus: false,
            style_class: 'ofb-battery-item',
        });
        if (this._batteryItem._ornamentIcon)
            this._batteryItem.remove_child(this._batteryItem._ornamentIcon);

        const batteryBox = new St.BoxLayout({
            style_class: 'ofb-battery-container',
            x_expand: true,
            x_align: Clutter.ActorAlign.FILL,
        });

        // Left earbud
        const leftCol = new St.BoxLayout({
            vertical: true,
            x_align: Clutter.ActorAlign.CENTER,
            x_expand: true,
            style_class: 'ofb-battery-col',
        });
        this._battLIcon = new St.Icon({
            gicon: Gio.FileIcon.new(Gio.File.new_for_path(`${this._assetsPath}/batt_l_white.png`)),
            style_class: 'ofb-battery-icon',
        });
        leftCol.add_child(this._battLIcon);
        this._battLVal = new St.Label({ text: '--', style_class: 'ofb-battery-val' });
        leftCol.add_child(this._battLVal);
        leftCol.add_child(new St.Label({ text: 'Left', style_class: 'ofb-battery-name' }));
        batteryBox.add_child(leftCol);

        // Right earbud
        const rightCol = new St.BoxLayout({
            vertical: true,
            x_align: Clutter.ActorAlign.CENTER,
            x_expand: true,
            style_class: 'ofb-battery-col',
        });
        this._battRIcon = new St.Icon({
            gicon: Gio.FileIcon.new(Gio.File.new_for_path(`${this._assetsPath}/batt_r_white.png`)),
            style_class: 'ofb-battery-icon',
        });
        rightCol.add_child(this._battRIcon);
        this._battRVal = new St.Label({ text: '--', style_class: 'ofb-battery-val' });
        rightCol.add_child(this._battRVal);
        rightCol.add_child(new St.Label({ text: 'Right', style_class: 'ofb-battery-name' }));
        batteryBox.add_child(rightCol);

        // Case
        const caseCol = new St.BoxLayout({
            vertical: true,
            x_align: Clutter.ActorAlign.CENTER,
            x_expand: true,
            style_class: 'ofb-battery-col',
        });
        this._battCIcon = new St.Icon({
            gicon: Gio.FileIcon.new(Gio.File.new_for_path(`${this._assetsPath}/batt_c_white.png`)),
            style_class: 'ofb-battery-icon',
        });
        caseCol.add_child(this._battCIcon);
        this._battCVal = new St.Label({ text: '--', style_class: 'ofb-battery-val' });
        caseCol.add_child(this._battCVal);
        caseCol.add_child(new St.Label({ text: 'Case', style_class: 'ofb-battery-name' }));
        batteryBox.add_child(caseCol);

        this._batteryItem.add_child(batteryBox);
        this.menu.addMenuItem(this._batteryItem);

        // 3. Noise Cancellation (ANC) mode buttons
        this._ancItem = new PopupMenu.PopupBaseMenuItem({
            reactive: false,
            can_focus: false,
            style_class: 'ofb-anc-item',
        });
        if (this._ancItem._ornamentIcon)
            this._ancItem.remove_child(this._ancItem._ornamentIcon);

        const ancBox = new St.BoxLayout({
            style_class: 'ofb-anc-container',
            x_expand: true,
            x_align: Clutter.ActorAlign.FILL,
        });

        this._ancButtons = {};
        this._ancIcons = {};
        this._ancLabels = {};

        ANC_MODES.forEach(mode => {
            const col = new St.BoxLayout({
                vertical: true,
                x_align: Clutter.ActorAlign.CENTER,
                x_expand: true,
                style_class: 'ofb-anc-col',
            });

            const icon = new St.Icon({
                gicon: Gio.FileIcon.new(Gio.File.new_for_path(`${this._assetsPath}/${mode.icon}`)),
                style_class: 'ofb-anc-icon',
            });

            const btn = new St.Button({
                style_class: 'ofb-anc-button',
                can_focus: true,
                child: icon,
            });
            btn.connect('clicked', () => {
                this._setAncMode(mode.id);
            });

            const lbl = new St.Label({
                text: mode.name,
                style_class: 'ofb-anc-label',
            });

            col.add_child(btn);
            col.add_child(lbl);
            ancBox.add_child(col);

            this._ancButtons[mode.id] = btn;
            this._ancIcons[mode.id] = icon;
            this._ancLabels[mode.id] = lbl;
        });

        this._ancItem.add_child(ancBox);
        this.menu.addMenuItem(this._ancItem);

        // 4. ANC Levels row (Ultra, Dynamic, General, Cosy)
        this._ancLevelsItem = new PopupMenu.PopupBaseMenuItem({
            reactive: false,
            can_focus: false,
            style_class: 'ofb-anc-levels-item',
        });
        if (this._ancLevelsItem._ornamentIcon)
            this._ancLevelsItem.remove_child(this._ancLevelsItem._ornamentIcon);

        this._ancLevelsBox = new St.BoxLayout({
            style_class: 'ofb-anc-levels-row',
            x_expand: true,
            x_align: Clutter.ActorAlign.CENTER,
        });

        this._levelButtons = {};
        ANC_LEVELS.forEach(lvl => {
            const btn = new St.Button({
                style_class: 'ofb-level-btn',
                label: lvl.name,
                can_focus: true,
            });
            btn.connect('clicked', () => {
                this._setAncLevel(lvl.id);
            });
            this._ancLevelsBox.add_child(btn);
            this._levelButtons[lvl.id] = btn;
        });

        this._ancLevelsItem.add_child(this._ancLevelsBox);
        this.menu.addMenuItem(this._ancLevelsItem);
        this._ancLevelsItem.visible = false;

        // Separator 1
        this._sep1 = new PopupMenu.PopupSeparatorMenuItem();
        this.menu.addMenuItem(this._sep1);

        // 5. Low-latency mode (Networking screenshot)
        this._lowLatencySwitch = new PopupMenu.PopupSwitchMenuItem('Enable low-latency mode', false);
        this._lowLatencySwitch.connect('toggled', (item, state) => {
            this._setLowLatency(state);
        });
        this.menu.addMenuItem(this._lowLatencySwitch);

        // Separator 2
        this._sep2 = new PopupMenu.PopupSeparatorMenuItem();
        this.menu.addMenuItem(this._sep2);

        // 6. Sound quality preference (LDAC vs AAC)
        this._sqHeader = new PopupMenu.PopupMenuItem('Sound quality preference:', {
            reactive: false,
            style_class: 'ofb-section-header',
        });
        this.menu.addMenuItem(this._sqHeader);

        this._sqQualityItem = new PopupMenu.PopupMenuItem('Prioritize sound quality (LDAC)');
        this._sqQualityItem.connect('activate', () => {
            this._setSoundQuality('sqp_quality');
        });
        this.menu.addMenuItem(this._sqQualityItem);

        this._sqConnItem = new PopupMenu.PopupMenuItem('Prioritize connection quality (AAC)');
        this._sqConnItem.connect('activate', () => {
            this._setSoundQuality('sqp_connectivity');
        });
        this.menu.addMenuItem(this._sqConnItem);

        // 7. Equalizer presets
        this._eqSubmenu = new PopupMenu.PopupSubMenuMenuItem('Equalizer');
        this._eqItems = {};
        EQ_PRESETS.forEach(preset => {
            const item = new PopupMenu.PopupMenuItem(preset.name);
            item.connect('activate', () => {
                this._setEqPreset(preset.id);
            });
            this._eqSubmenu.menu.addMenuItem(item);
            this._eqItems[preset.id] = item;
        });
        this.menu.addMenuItem(this._eqSubmenu);

        // Separator 3 & Open App
        this._sep3 = new PopupMenu.PopupSeparatorMenuItem();
        this.menu.addMenuItem(this._sep3);

        this._openAppItem = new PopupMenu.PopupImageMenuItem('Open OpenFreebuds…', 'preferences-system-symbolic');
        this._openAppItem.connect('activate', () => {
            this._client.runShortcut('show_main_window').catch(() => {});
        });
        this.menu.addMenuItem(this._openAppItem);
    }

    _applyAppearanceSettings() {
        // Section visibilities
        const showBattery = this._settings.get_boolean('show-battery');
        const showAncModes = this._settings.get_boolean('show-anc-modes');
        const showLowLatency = this._settings.get_boolean('show-low-latency');
        const showSoundQuality = this._settings.get_boolean('show-sound-quality');
        const showEqualizer = this._settings.get_boolean('show-equalizer');
        const showSettingsBtn = this._settings.get_boolean('show-settings-button');
        const showOpenApp = this._settings.get_boolean('show-open-app');
        const showAncLabels = this._settings.get_boolean('show-anc-labels');

        this._batteryItem.visible = showBattery;
        this._ancItem.visible = showAncModes;
        this._settingsBtn.visible = showSettingsBtn;
        this._lowLatencySwitch.visible = showLowLatency;
        this._sep1.visible = showLowLatency || showSoundQuality || showEqualizer;

        this._sqHeader.visible = showSoundQuality;
        this._sqQualityItem.visible = showSoundQuality;
        this._sqConnItem.visible = showSoundQuality;
        this._sep2.visible = showSoundQuality;

        this._eqSubmenu.visible = showEqualizer;

        this._openAppItem.visible = showOpenApp;
        this._sep3.visible = showOpenApp;

        // ANC labels visibility
        for (const lbl of Object.values(this._ancLabels))
            lbl.visible = showAncLabels;

        // Button and Icon sizes
        const btnSize = Math.max(36, this._settings.get_int('anc-button-size'));
        const iconSize = Math.max(16, this._settings.get_int('anc-icon-size'));
        const battIconSize = Math.max(12, this._settings.get_int('battery-icon-size'));

        for (const btn of Object.values(this._ancButtons))
            btn.set_style(`width: ${btnSize}px; height: ${btnSize}px; border-radius: ${Math.floor(btnSize / 2)}px;`);

        for (const icon of Object.values(this._ancIcons))
            icon.icon_size = iconSize;

        if (this._battLIcon) this._battLIcon.icon_size = battIconSize;
        if (this._battRIcon) this._battRIcon.icon_size = battIconSize;
        if (this._battCIcon) this._battCIcon.icon_size = battIconSize;

        this._updateSubtitle();
    }

    _onSettingsChanged(key) {
        if (key === 'poll-interval')
            this._startPolling();
        else if (key === 'button-subtitle')
            this._updateSubtitle();
        else
            this._applyAppearanceSettings();
    }

    async _tryAutoStartDevice() {
        try {
            const configPath = `${GLib.get_home_dir()}/.var/app/pw.mmk.OpenFreebuds/config/openfreebuds/openfreebuds_qt.json`;
            const file = Gio.File.new_for_path(configPath);
            if (!file.query_exists(null))
                return;

            const [ok, contents] = file.load_contents(null);
            if (ok) {
                const config = JSON.parse(new TextDecoder('utf-8').decode(contents));
                const dev = config.device;
                if (dev && dev.name && dev.address)
                    await this._client.callRpc('start', [dev.name, dev.address]);
            }
        } catch (e) {
            // Ignore auto-start errors
        }
    }

    async _pollStatus() {
        try {
            const state = await this._client.getState();
            if (state === STATE_STOPPED) {
                // Daemon is running but device driver is stopped: try starting configured device
                await this._tryAutoStartDevice();
                this.visible = false;
                return;
            }

            if (state !== STATE_CONNECTED) {
                this.visible = false;
                return;
            }

            const [deviceName] = await this._client.getDeviceTags();
            if (deviceName && deviceName !== this._deviceName) {
                this._deviceName = deviceName;
                this.title = deviceName;
                this.menu.setHeader('audio-headphones-symbolic', deviceName, 'Huawei FreeBuds');
            }

            const props = await this._client.getAllProperties();
            this._lastProps = props;
            this._updateUI(props);
            this.visible = true;
        } catch (err) {
            this.visible = false;
        }
    }

    _updateSubtitle() {
        const mode = this._currentMode || 'normal';
        const activeModeObj = ANC_MODES.find(m => m.id === mode);
        const modeLabel = activeModeObj ? activeModeObj.name : mode;

        const batt = (this._lastProps && this._lastProps.battery) ? this._lastProps.battery : {};
        const left = batt.left !== undefined ? `${batt.left}%` : '--';
        const right = batt.right !== undefined ? `${batt.right}%` : '--';

        const subtitleMode = this._settings.get_string('button-subtitle');
        if (subtitleMode === 'battery')
            this.subtitle = `L: ${left} R: ${right}`;
        else if (subtitleMode === 'both')
            this.subtitle = `L: ${left} R: ${right} • ${modeLabel}`;
        else
            this.subtitle = modeLabel; // Default: 'anc-mode' -> 'Off' / 'Noise Cancelling' / 'Awareness'
    }

    _updateUI(props) {
        if (!props) return;

        // Battery
        const batt = props.battery || {};
        const left = batt.left !== undefined ? `${batt.left}%` : '--';
        const right = batt.right !== undefined ? `${batt.right}%` : '--';
        const caseB = batt.case !== undefined ? `${batt.case}%` : '--';

        this._battLVal.text = left;
        this._battRVal.text = right;
        this._battCVal.text = caseB;

        // ANC
        const anc = props.anc || {};
        const mode = anc.mode || 'normal';
        this._currentMode = mode;

        for (const [mId, btn] of Object.entries(this._ancButtons)) {
            const isActive = mId === mode;
            if (isActive) {
                btn.add_style_class_name('active');
                this._ancLabels[mId].add_style_class_name('active');
            } else {
                btn.remove_style_class_name('active');
                this._ancLabels[mId].remove_style_class_name('active');
            }
        }

        // ANC levels
        const showAncLevels = this._settings.get_boolean('show-anc-levels');
        if (showAncLevels && mode === 'cancellation' && anc.level && anc.level_options) {
            this._currentLevel = anc.level;
            const availableLevels = anc.level_options.split(',');
            for (const [lvlId, btn] of Object.entries(this._levelButtons)) {
                btn.visible = availableLevels.includes(lvlId);
                if (lvlId === anc.level)
                    btn.add_style_class_name('active');
                else
                    btn.remove_style_class_name('active');
            }
            this._ancLevelsItem.visible = true;
        } else {
            this._ancLevelsItem.visible = false;
        }

        // Low latency switch
        const config = props.config || {};
        const isLowLatency = config.low_latency === 'true' || config.low_latency === true;
        if (this._lowLatencySwitch.state !== isLowLatency)
            this._lowLatencySwitch.setToggleState(isLowLatency);

        // Sound quality preference
        const sound = props.sound || {};
        const sqp = sound.quality_preference || 'sqp_connectivity';
        this._currentSqp = sqp;
        this._sqQualityItem.setOrnament(sqp === 'sqp_quality' ? PopupMenu.Ornament.DOT : PopupMenu.Ornament.NONE);
        this._sqConnItem.setOrnament(sqp === 'sqp_connectivity' ? PopupMenu.Ornament.DOT : PopupMenu.Ornament.NONE);

        // Equalizer
        const eqPreset = sound.equalizer_preset || 'equalizer_preset_default';
        this._currentEq = eqPreset;
        for (const [eqId, item] of Object.entries(this._eqItems))
            item.setOrnament(eqId === eqPreset ? PopupMenu.Ornament.DOT : PopupMenu.Ornament.NONE);

        // Update subtitle (Noise Cancelling / Off / Awareness) and checked state
        this._updateSubtitle();
        this.checked = mode !== 'normal';
    }

    async _setAncMode(mode) {
        this._currentMode = mode;
        // Optimistic UI update
        for (const [mId, btn] of Object.entries(this._ancButtons)) {
            const isActive = mId === mode;
            if (isActive) {
                btn.add_style_class_name('active');
                this._ancLabels[mId].add_style_class_name('active');
            } else {
                btn.remove_style_class_name('active');
                this._ancLabels[mId].remove_style_class_name('active');
            }
        }
        const showAncLevels = this._settings.get_boolean('show-anc-levels');
        this._ancLevelsItem.visible = showAncLevels && mode === 'cancellation';
        this.checked = mode !== 'normal';
        this._updateSubtitle();

        try {
            await this._client.setProperty('anc', 'mode', mode);
            await this._pollStatus();
        } catch (e) {
            console.error('OpenFreebuds setAncMode error:', e);
        }
    }

    async _cycleAncMode() {
        const order = ['normal', 'cancellation', 'awareness'];
        const nextIndex = (order.indexOf(this._currentMode) + 1) % order.length;
        await this._setAncMode(order[nextIndex]);
    }

    async _setAncLevel(level) {
        this._currentLevel = level;
        for (const [lvlId, btn] of Object.entries(this._levelButtons)) {
            if (lvlId === level)
                btn.add_style_class_name('active');
            else
                btn.remove_style_class_name('active');
        }
        try {
            await this._client.setProperty('anc', 'level', level);
            await this._pollStatus();
        } catch (e) {
            console.error('OpenFreebuds setAncLevel error:', e);
        }
    }

    async _setLowLatency(enabled) {
        try {
            await this._client.setProperty('config', 'low_latency', JSON.stringify(enabled));
            await this._pollStatus();
        } catch (e) {
            console.error('OpenFreebuds setLowLatency error:', e);
        }
    }

    async _setSoundQuality(preference) {
        try {
            await this._client.setProperty('sound', 'quality_preference', preference);
            await this._pollStatus();
        } catch (e) {
            console.error('OpenFreebuds setSoundQuality error:', e);
        }
    }

    async _setEqPreset(preset) {
        try {
            await this._client.setProperty('sound', 'equalizer_preset', preset);
            await this._pollStatus();
        } catch (e) {
            console.error('OpenFreebuds setEqPreset error:', e);
        }
    }

    destroy() {
        if (this._timeoutId) {
            GLib.source_remove(this._timeoutId);
            this._timeoutId = null;
        }
        if (this._settingsSignals) {
            this._settingsSignals.forEach(id => this._settings.disconnect(id));
            this._settingsSignals = [];
        }
        super.destroy();
    }
});

const FreeBudsIndicator = GObject.registerClass(
class FreeBudsIndicator extends QuickSettings.SystemIndicator {
    _init(extension) {
        super._init();
        this._extension = extension;

        this._toggle = new FreeBudsToggle(this._extension);
        this.quickSettingsItems.push(this._toggle);
    }

    destroy() {
        if (this._toggle) {
            const idx = this.quickSettingsItems.indexOf(this._toggle);
            if (idx !== -1)
                this.quickSettingsItems.splice(idx, 1);
            this._toggle.destroy();
            this._toggle = null;
        }
        super.destroy();
    }
});

export default class OpenFreebudsExtension extends Extension {
    enable() {
        this._indicator = new FreeBudsIndicator(this);
        Main.panel.statusArea.quickSettings.addExternalIndicator(this._indicator);
    }

    disable() {
        if (this._indicator) {
            const parent = this._indicator.get_parent();
            if (parent)
                parent.remove_child(this._indicator);
            this._indicator.destroy();
            this._indicator = null;
        }
    }
}
