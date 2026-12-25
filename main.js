const { Plugin, Setting, PluginSettingTab, Notice, normalizePath } = require("obsidian");



const SCHEDULER\_DEFAULTS = {

&#x20; schedules: \[],

&#x20; mirrorToVaultFile: false,

&#x20; schedulesFilePath: "scheduler-schedules.json"

};



class TemplateScheduler extends Plugin {

&#x20; async onload() {

&#x20;   await this.loadSettings();

&#x20;   this.addSettingTab(new TemplateSchedulerSettingTab(this.app, this));



&#x20;   this.addCommand({

&#x20;     id: "run-due-schedules",

&#x20;     name: "Run due schedules now",

&#x20;     callback: () => this.runDueSchedules(false, true)

&#x20;   });



&#x20;   this.addCommand({

&#x20;     id: "run-all-schedules",

&#x20;     name: "Run all enabled schedules now",

&#x20;     callback: () => this.runDueSchedules(true, true)

&#x20;   });



&#x20;   this.registerInterval(

&#x20;     window.setInterval(() => {

&#x20;       void this.runDueSchedules(false, false);

&#x20;     }, 60 \* 1000)

&#x20;   );

&#x20; }



&#x20; async loadSettings() {

&#x20;   const data = await this.loadData();

&#x20;   this.settings = Object.assign({}, SCHEDULER\_DEFAULTS, data || {});

&#x20;   if (!Array.isArray(this.settings.schedules)) {

&#x20;     this.settings.schedules = \[];

&#x20;   }

&#x20;   for (const s of this.settings.schedules) {

&#x20;     if (typeof s.enabled !== "boolean") s.enabled = true;

&#x20;   }

&#x20; }



&#x20; async saveSettings(writeMirror = false) {

&#x20;   await this.saveData(this.settings);

&#x20;   if (writeMirror \&\& this.settings.mirrorToVaultFile) {

&#x20;     await this.saveSchedulesToFile(false);

&#x20;   }

&#x20; }



&#x20; async loadSchedulesFromFile() {

&#x20;   try {

&#x20;     const path = normalizePath(this.settings.schedulesFilePath || "scheduler-schedules.json");

&#x20;     const adapter = this.app.vault.adapter;

&#x20;     if (!(await adapter.exists(path))) {

&#x20;       new Notice(`Schedules file not found: ${path}`);

&#x20;       return;

&#x20;     }

&#x20;     const text = await adapter.read(path);

&#x20;     const parsed = JSON.parse(text);

&#x20;     if (!Array.isArray(parsed)) {

&#x20;       new Notice("Schedules JSON must contain an array of schedule objects.");

&#x20;       return;

&#x20;     }

&#x20;     this.settings.schedules = parsed.map((s) => ({

&#x20;       id: s.id || `sched\_${Date.now()}\_${Math.random().toString(36).slice(2, 6)}`,

&#x20;       file: typeof s.file === "string" ? s.file : "",

&#x20;       intervalType: s.intervalType || "days",

&#x20;       intervalValue: Number(s.intervalValue) > 0 ? Number(s.intervalValue) : 1,

&#x20;       time: typeof s.time === "string" ? s.time : "",

&#x20;       lastRun: typeof s.lastRun === "number" ? s.lastRun : null,

&#x20;       enabled: typeof s.enabled === "boolean" ? s.enabled : true

&#x20;     }));

&#x20;     await this.saveSettings(false);

&#x20;     new Notice(`Loaded ${this.settings.schedules.length} schedules from ${path}.`);

&#x20;   } catch (err) {

&#x20;     console.error("Template Scheduler: failed to load schedules file", err);

&#x20;     new Notice(`Failed to load schedules: ${err.message}`);

&#x20;   }

&#x20; }



&#x20; async saveSchedulesToFile(notify = true) {

&#x20;   try {

&#x20;     const path = normalizePath(this.settings.schedulesFilePath || "scheduler-schedules.json");

&#x20;     const adapter = this.app.vault.adapter;

&#x20;     await adapter.write(path, JSON.stringify(this.settings.schedules, null, 2));

&#x20;     if (notify) {

&#x20;       new Notice(`Exported ${this.settings.schedules.length} schedules to ${path}.`);

&#x20;     }

&#x20;   } catch (err) {

&#x20;     console.error("Template Scheduler: failed to save schedules file", err);

&#x20;     if (notify) {

&#x20;       new Notice(`Failed to export schedules: ${err.message}`);

&#x20;     }

&#x20;   }

&#x20; }



&#x20; getGroupedMarkdownFiles() {

&#x20;   const filesByFolder = {};

&#x20;   for (const f of this.app.vault.getMarkdownFiles()) {

&#x20;     const folder = f.parent ? f.parent.path : "";

&#x20;     if (!filesByFolder\[folder]) filesByFolder\[folder] = \[];

&#x20;     filesByFolder\[folder].push(f.path);

&#x20;   }



&#x20;   return Object.keys(filesByFolder)

&#x20;     .sort()

&#x20;     .map((folder) => ({

&#x20;       folder: folder || "(root)",

&#x20;       files: filesByFolder\[folder].sort()

&#x20;     }));

&#x20; }



&#x20; isScheduleDue(s, now, force) {

&#x20;   if (!s.enabled || !s.file) return false;

&#x20;   if (force) return true;



&#x20;   if (s.intervalType === "once") {

&#x20;     if (!s.time) return false;

&#x20;     const target = new Date(s.time).getTime();

&#x20;     if (Number.isNaN(target)) return false;

&#x20;     return now >= target \&\& (s.lastRun === null || s.lastRun < target);

&#x20;   }



&#x20;   let intervalMs = 0;

&#x20;   switch (s.intervalType) {

&#x20;     case "minutes": intervalMs = s.intervalValue \* 60 \* 1000; break;

&#x20;     case "hours": intervalMs = s.intervalValue \* 60 \* 60 \* 1000; break;

&#x20;     case "days": intervalMs = s.intervalValue \* 24 \* 60 \* 60 \* 1000; break;

&#x20;     case "weeks": intervalMs = s.intervalValue \* 7 \* 24 \* 60 \* 60 \* 1000; break;

&#x20;     case "months": intervalMs = s.intervalValue \* 30 \* 24 \* 60 \* 60 \* 1000; break;

&#x20;     default: return false;

&#x20;   }



&#x20;   if (intervalMs <= 0) return false;

&#x20;   return s.lastRun === null || (now - s.lastRun >= intervalMs);

&#x20; }



&#x20; async runDueSchedules(force = false, notify = false) {

&#x20;   const now = Date.now();

&#x20;   const toRun = this.settings.schedules.filter((s) => this.isScheduleDue(s, now, force));



&#x20;   if (toRun.length === 0) {

&#x20;     if (notify) new Notice("No schedules are due.");

&#x20;     return;

&#x20;   }



&#x20;   let ran = 0;

&#x20;   for (const s of toRun) {

&#x20;     const ok = await this.runSchedule(s, notify);

&#x20;     if (ok) {

&#x20;       s.lastRun = Date.now();

&#x20;       ran++;

&#x20;     }

&#x20;   }



&#x20;   if (ran > 0) {

&#x20;     await this.saveSettings(false);

&#x20;     if (notify) new Notice(`Ran ${ran} schedule(s).`);

&#x20;   }

&#x20; }



&#x20; async runSchedule(schedule, notify = false) {

&#x20;   const filePath = normalizePath(schedule.file);

&#x20;   const file = this.app.vault.getFileByPath(filePath);

&#x20;   if (!file) {

&#x20;     console.warn("Template Scheduler: file not found:", filePath);

&#x20;     if (notify) new Notice(`Scheduled file not found: ${filePath}`);

&#x20;     return false;

&#x20;   }



&#x20;   try {

&#x20;     const plugins = this.app.plugins \&\& this.app.plugins.plugins;

&#x20;     const templater = plugins ? plugins\["templater-obsidian"] : null;

&#x20;     const runner = templater ? templater.templater : null;



&#x20;     if (!runner || typeof runner.run\_template\_on\_file\_content !== "function") {

&#x20;       console.warn("Template Scheduler: Templater is not installed or enabled.");

&#x20;       if (notify) new Notice("Templater must be installed and enabled to run scheduled templates.");

&#x20;       return false;

&#x20;     }



&#x20;     const templateContent = await this.app.vault.cachedRead(file);

&#x20;     await runner.run\_template\_on\_file\_content(file, templateContent);

&#x20;     return true;

&#x20;   } catch (err) {

&#x20;     console.error("Template Scheduler: error running schedule", filePath, err);

&#x20;     if (notify) new Notice(`Error running ${filePath}: ${err.message}`);

&#x20;     return false;

&#x20;   }

&#x20; }

}



class TemplateSchedulerSettingTab extends PluginSettingTab {

&#x20; constructor(app, plugin) {

&#x20;   super(app, plugin);

&#x20;   this.plugin = plugin;

&#x20; }



&#x20; display() {

&#x20;   const { containerEl } = this;

&#x20;   containerEl.empty();



&#x20;   new Setting(containerEl).setName("Schedules").setHeading();



&#x20;   new Setting(containerEl)

&#x20;     .setName("Add schedule")

&#x20;     .setDesc("Add a Markdown template file to run automatically.")

&#x20;     .addButton((btn) =>

&#x20;       btn

&#x20;         .setButtonText("Add")

&#x20;         .setCta()

&#x20;         .onClick(async () => {

&#x20;           this.plugin.settings.schedules.push({

&#x20;             id: `sched\_${Date.now()}`,

&#x20;             file: "",

&#x20;             intervalType: "days",

&#x20;             intervalValue: 1,

&#x20;             time: "",

&#x20;             lastRun: null,

&#x20;             enabled: true

&#x20;           });

&#x20;           await this.plugin.saveSettings(true);

&#x20;           this.display();

&#x20;         })

&#x20;     );



&#x20;   const grouped = this.plugin.getGroupedMarkdownFiles();



&#x20;   this.plugin.settings.schedules.forEach((s, idx) => {

&#x20;     const card = containerEl.createDiv({ cls: "ts-schedule-card" });

&#x20;     card.createDiv({ cls: "ts-schedule-header", text: `Schedule ${idx + 1}` });



&#x20;     new Setting(card)

&#x20;       .setName("Enabled")

&#x20;       .addToggle((toggle) =>

&#x20;         toggle.setValue(s.enabled !== false).onChange(async (v) => {

&#x20;           s.enabled = v;

&#x20;           await this.plugin.saveSettings(true);

&#x20;         })

&#x20;       );



&#x20;     new Setting(card)

&#x20;       .setName("Template file")

&#x20;       .setDesc("Choose the Markdown file to run.")

&#x20;       .addDropdown((dropdown) => {

&#x20;         dropdown.addOption("", "-- Select a file --");

&#x20;         grouped.forEach((g) => {

&#x20;           g.files.forEach((file) => {

&#x20;             const label = `${g.folder} / ${file.split("/").pop()}`;

&#x20;             dropdown.addOption(file, label);

&#x20;           });

&#x20;         });

&#x20;         dropdown.setValue(s.file || "");

&#x20;         dropdown.onChange(async (v) => {

&#x20;           s.file = v;

&#x20;           await this.plugin.saveSettings(true);

&#x20;         });

&#x20;       });



&#x20;     new Setting(card)

&#x20;       .setName("Interval type")

&#x20;       .setDesc("How often to run this template.")

&#x20;       .addDropdown((dropdown) =>

&#x20;         dropdown

&#x20;           .addOption("minutes", "Every X minutes")

&#x20;           .addOption("hours", "Every X hours")

&#x20;           .addOption("days", "Every X days")

&#x20;           .addOption("weeks", "Every X weeks")

&#x20;           .addOption("months", "Every X months")

&#x20;           .addOption("once", "Once at specific time")

&#x20;           .setValue(s.intervalType)

&#x20;           .onChange(async (v) => {

&#x20;             s.intervalType = v;

&#x20;             await this.plugin.saveSettings(true);

&#x20;             this.display();

&#x20;           })

&#x20;       );



&#x20;     if (s.intervalType !== "once") {

&#x20;       new Setting(card)

&#x20;         .setName("Interval value")

&#x20;         .setDesc(`Run every this many ${s.intervalType}.`)

&#x20;         .addText((text) =>

&#x20;           text.setValue(String(s.intervalValue)).onChange(async (v) => {

&#x20;             const num = parseInt(v, 10);

&#x20;             if (!Number.isNaN(num) \&\& num > 0) {

&#x20;               s.intervalValue = num;

&#x20;               await this.plugin.saveSettings(true);

&#x20;             }

&#x20;           })

&#x20;         );

&#x20;     } else {

&#x20;       new Setting(card)

&#x20;         .setName("Date and time")

&#x20;         .setDesc("Run once at this local time (YYYY-MM-DDTHH:MM).")

&#x20;         .addText((text) =>

&#x20;           text.setPlaceholder("2026-12-31T09:00").setValue(s.time || "").onChange(async (v) => {

&#x20;             s.time = v.trim();

&#x20;             await this.plugin.saveSettings(true);

&#x20;           })

&#x20;         );

&#x20;     }



&#x20;     new Setting(card)

&#x20;       .setName("Last run")

&#x20;       .setDesc(s.lastRun ? new Date(s.lastRun).toLocaleString() : "Never")

&#x20;       .addButton((btn) =>

&#x20;         btn.setButtonText("Run now").onClick(async () => {

&#x20;           const ok = await this.plugin.runSchedule(s, true);

&#x20;           if (ok) {

&#x20;             s.lastRun = Date.now();

&#x20;             await this.plugin.saveSettings(false);

&#x20;             new Notice(`Ran ${s.file}.`);

&#x20;             this.display();

&#x20;           }

&#x20;         })

&#x20;       )

&#x20;       .addButton((btn) =>

&#x20;         btn.setButtonText("Delete").setWarning().onClick(async () => {

&#x20;           this.plugin.settings.schedules.splice(idx, 1);

&#x20;           await this.plugin.saveSettings(true);

&#x20;           this.display();

&#x20;         })

&#x20;       );

&#x20;   });



&#x20;   new Setting(containerEl).setName("JSON import and export").setHeading();



&#x20;   new Setting(containerEl)

&#x20;     .setName("Mirror schedule edits to vault JSON file")

&#x20;     .setDesc("Off by default to avoid unnecessary sync traffic. Only writes when you add, edit, or delete schedules.")

&#x20;     .addToggle((toggle) =>

&#x20;       toggle.setValue(this.plugin.settings.mirrorToVaultFile).onChange(async (v) => {

&#x20;         this.plugin.settings.mirrorToVaultFile = v;

&#x20;         await this.plugin.saveSettings(false);

&#x20;       })

&#x20;     );



&#x20;   new Setting(containerEl)

&#x20;     .setName("Vault JSON file path")

&#x20;     .setDesc("Relative vault path used for manual export or import.")

&#x20;     .addText((text) =>

&#x20;       text.setValue(this.plugin.settings.schedulesFilePath).onChange(async (v) => {

&#x20;         this.plugin.settings.schedulesFilePath = v.trim() || "scheduler-schedules.json";

&#x20;         await this.plugin.saveSettings(false);

&#x20;       })

&#x20;     );



&#x20;   new Setting(containerEl)

&#x20;     .setName("Export or reload schedules")

&#x20;     .setDesc("Manually export your schedules to JSON or reload from an edited file.")

&#x20;     .addButton((btn) =>

&#x20;       btn.setButtonText("Export JSON").onClick(() => this.plugin.saveSchedulesToFile(true))

&#x20;     )

&#x20;     .addButton((btn) =>

&#x20;       btn.setButtonText("Reload JSON").onClick(async () => {

&#x20;         await this.plugin.loadSchedulesFromFile();

&#x20;         this.display();

&#x20;       })

&#x20;     );

&#x20; }

}



module.exports = TemplateScheduler;



