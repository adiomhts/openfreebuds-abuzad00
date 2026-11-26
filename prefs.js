import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
import { ExtensionPreferences } from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

export default class OpenFreebudsPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();

        // -------------------------------------------------------------
        // Page 1: Sections
        // -------------------------------------------------------------
        const sectionsPage = new Adw.PreferencesPage({
            title: 'Sections',
            iconName: 'view-list-bullet-symbolic',
        });

        const sectionsGroup = new Adw.PreferencesGroup({
            title: 'Visible Controls in Submenu',
            description: 'Choose which controls and sections appear in the Quick Settings submenu.',
        });
        sectionsPage.add(sectionsGroup);

        const addSwitch = (key, title, subtitle) => {
            const row = new Adw.SwitchRow({ title, subtitle });
            sectionsGroup.add(row);
            settings.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
        };

        addSwitch('show-battery', 'Battery Status', 'Display battery level indicators for earbuds and charging case');
        addSwitch('show-anc-modes', 'Noise Control Modes', 'Display Noise Cancelling, Off, and Awareness buttons');
        addSwitch('show-anc-levels', 'ANC Intensity Levels', 'Display level options (Cosy, General, Ultra, Dynamic) when ANC is active');
        addSwitch('show-low-latency', 'Low-Latency Mode Switch', 'Display toggle for low-latency audio mode');
        addSwitch('show-sound-quality', 'Sound Quality Preference', 'Display LDAC vs AAC preference options');
        addSwitch('show-equalizer', 'Equalizer Presets', 'Display Equalizer presets submenu');
        addSwitch('show-settings-button', 'Header Settings Shortcut', 'Show the settings icon in the header that opens OpenFreebuds');
        addSwitch('show-open-app', 'Open App Menu Item', 'Show item in footer to launch OpenFreebuds window');

        window.add(sectionsPage);

        // -------------------------------------------------------------
        // Page 2: Appearance & Sizing
        // -------------------------------------------------------------
        const appearancePage = new Adw.PreferencesPage({
            title: 'Appearance',
            iconName: 'preferences-desktop-display-symbolic',
        });

        const ancGroup = new Adw.PreferencesGroup({
            title: 'Noise Control Buttons',
            description: 'Customize the appearance of the 3 ANC circular buttons.',
        });
        appearancePage.add(ancGroup);

        const buttonSizeRow = new Adw.SpinRow({
            title: 'Button Diameter',
            subtitle: 'Diameter in pixels of circular mode buttons (default: 56)',
            adjustment: new Gtk.Adjustment({
                lower: 40,
                upper: 80,
                step_increment: 2,
                page_increment: 10,
            }),
        });
        ancGroup.add(buttonSizeRow);
        settings.bind('anc-button-size', buttonSizeRow, 'value', Gio.SettingsBindFlags.DEFAULT);

        const iconSizeRow = new Adw.SpinRow({
            title: 'Icon Size',
            subtitle: 'Size in pixels of the icons inside mode buttons (default: 30)',
            adjustment: new Gtk.Adjustment({
                lower: 20,
                upper: 48,
                step_increment: 2,
                page_increment: 6,
            }),
        });
        ancGroup.add(iconSizeRow);
        settings.bind('anc-icon-size', iconSizeRow, 'value', Gio.SettingsBindFlags.DEFAULT);

        const ancLabelsRow = new Adw.SwitchRow({
            title: 'Show Mode Labels',
            subtitle: 'Display text labels (Noise Cancelling, Off, Awareness) under the buttons',
        });
        ancGroup.add(ancLabelsRow);
        settings.bind('show-anc-labels', ancLabelsRow, 'active', Gio.SettingsBindFlags.DEFAULT);

        const batteryGroup = new Adw.PreferencesGroup({
            title: 'Battery Indicators',
            description: 'Customize the appearance of the battery section.',
        });
        appearancePage.add(batteryGroup);

        const battIconSizeRow = new Adw.SpinRow({
            title: 'Battery Icon Size',
            subtitle: 'Size in pixels of earbud and case icons (default: 20)',
            adjustment: new Gtk.Adjustment({
                lower: 14,
                upper: 36,
                step_increment: 2,
                page_increment: 4,
            }),
        });
        batteryGroup.add(battIconSizeRow);
        settings.bind('battery-icon-size', battIconSizeRow, 'value', Gio.SettingsBindFlags.DEFAULT);

        window.add(appearancePage);

        // -------------------------------------------------------------
        // Page 3: Behavior
        // -------------------------------------------------------------
        const behaviorPage = new Adw.PreferencesPage({
            title: 'Behavior',
            iconName: 'preferences-system-symbolic',
        });

        const toggleGroup = new Adw.PreferencesGroup({
            title: 'Quick Settings Toggle Button',
            description: 'Configure appearance and action of the main button in Quick Settings.',
        });
        behaviorPage.add(toggleGroup);

        const subtitleRow = new Adw.ComboRow({
            title: 'Button Subtitle Text',
            subtitle: 'What text is displayed under the device name on the button',
            model: Gtk.StringList.new([
                'Noise Control Mode (Off / Noise Cancelling / Awareness)',
                'Battery Percentage (e.g. L: 95% R: 85%)',
                'Both (Battery & Mode)',
            ]),
        });
        toggleGroup.add(subtitleRow);

        const subtitleMap = ['anc-mode', 'battery', 'both'];
        const currentSubtitle = settings.get_string('button-subtitle');
        const subIdx = subtitleMap.indexOf(currentSubtitle);
        subtitleRow.selected = subIdx !== -1 ? subIdx : 0;
        subtitleRow.connect('notify::selected', () => {
            settings.set_string('button-subtitle', subtitleMap[subtitleRow.selected]);
        });

        const actionRow = new Adw.ComboRow({
            title: 'Main Button Click Action',
            subtitle: 'Action when clicking directly on the toggle icon/title',
            model: Gtk.StringList.new([
                'Cycle Noise Control Mode (Off → ANC → Awareness)',
                'Open Settings Submenu',
            ]),
        });
        toggleGroup.add(actionRow);

        const currentAction = settings.get_string('quick-toggle-action');
        actionRow.selected = currentAction === 'open-menu' ? 1 : 0;
        actionRow.connect('notify::selected', () => {
            settings.set_string('quick-toggle-action', actionRow.selected === 1 ? 'open-menu' : 'cycle-anc');
        });

        const refreshGroup = new Adw.PreferencesGroup({
            title: 'Status Polling',
            description: 'Configure communication with the OpenFreebuds background daemon.',
        });
        behaviorPage.add(refreshGroup);

        const pollRow = new Adw.SpinRow({
            title: 'Polling Interval',
            subtitle: 'Time between status refreshes in seconds (default: 3)',
            adjustment: new Gtk.Adjustment({
                lower: 1,
                upper: 10,
                step_increment: 1,
                page_increment: 2,
            }),
        });
        refreshGroup.add(pollRow);
        settings.bind('poll-interval', pollRow, 'value', Gio.SettingsBindFlags.DEFAULT);

        window.add(behaviorPage);
    }
}
