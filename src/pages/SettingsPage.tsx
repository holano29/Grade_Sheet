import { useState } from 'react';
import { CatalogEditor } from '../components/settings/CatalogEditor';
import { GradeScaleEditor } from '../components/settings/GradeScaleEditor';
import { TemplateEditor } from '../components/settings/TemplateEditor';
import { TransmutationBuilder } from '../components/settings/TransmutationBuilder';
import { Button, Field, controlClass } from '../components/ui';
import { DarkModeToggle, ThemePicker } from '../components/AppearanceControls';
import { useGradeStore } from '../store/useGradeStore';

const TABS = ['General', 'Catalog', 'Transmutation', 'Representations', 'Templates'] as const;

export function SettingsPage() {
  const state = useGradeStore();
  const [tab, setTab] = useState<(typeof TABS)[number]>('General');
  const [school, setSchool] = useState(state.schoolName);
  const [teacher, setTeacher] = useState(state.teacherName);
  const [logoLeft, setLogoLeft] = useState(state.logoLeft);
  const [logoRight, setLogoRight] = useState(state.logoRight);
  const [logoError, setLogoError] = useState('');
  const [groupId, setGroupId] = useState(state.defaultGroupId);
  const [scaleId, setScaleId] = useState(state.defaultScaleId);
  const [templateId, setTemplateId] = useState(state.defaultTemplateId);
  return (
    <div className="mx-auto max-w-5xl space-y-6 px-5 py-6">
      <div>
        <h2 className="font-display text-4xl">General settings</h2>
        <p className="text-sm text-muted">These choices apply to the whole grade book. Each class can still pick its own transmutation group, representation, and grade components.</p>
      </div>
      <section className="space-y-3 rounded-2xl border border-line bg-surface p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-2xl">Appearance</h3>
            <p className="text-sm text-muted">Harbor is white and blue. Each theme has a light and a dark version.</p>
          </div>
          <DarkModeToggle />
        </div>
        <ThemePicker />
      </section>
      <div className="flex flex-wrap gap-2">
        {TABS.map((item) => (
          <button key={item} type="button" className={`rounded-full px-4 py-1.5 text-sm font-semibold ${tab === item ? 'bg-accent text-on-accent' : 'bg-surface'}`} onClick={() => setTab(item)}>
            {item}
          </button>
        ))}
      </div>
      {tab === 'General' ? (
        <form className="grid gap-3 rounded-2xl border border-line bg-surface p-4" onSubmit={(event) => {
          event.preventDefault();
          void state.saveProfile(school, teacher);
          void state.saveLogos(logoLeft, logoRight);
          void state.saveDefaults(groupId, scaleId, templateId);
        }}>
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="School"><input className={controlClass} value={school} onChange={(event) => setSchool(event.target.value)} /></Field>
            <Field label="Name on exports"><input className={controlClass} value={teacher} onChange={(event) => setTeacher(event.target.value)} /></Field>
            <Field label="Default transmutation group">
              <select className={controlClass} value={groupId} onChange={(event) => setGroupId(event.target.value)}>
                {state.groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
              </select>
            </Field>
            <Field label="Default grade representation">
              <select className={controlClass} value={scaleId} onChange={(event) => setScaleId(event.target.value)}>
                {state.scales.map((scale) => <option key={scale.id} value={scale.id}>{scale.name}</option>)}
              </select>
            </Field>
            <Field label="Default grade template">
              <select className={controlClass} value={templateId} onChange={(event) => setTemplateId(event.target.value)}>
                <option value="custom">Custom setup</option>
                {state.templates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
              </select>
            </Field>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <LogoField label="Left logo" value={logoLeft} onChange={setLogoLeft} onError={setLogoError} />
            <LogoField label="Right logo" value={logoRight} onChange={setLogoRight} onError={setLogoError} />
          </div>
          <p className="text-sm text-muted">Logos are printed at the top of the exported Excel workbook and PDF. Use a PNG or JPEG under 1.5 MB.</p>
          {logoError ? <p className="text-sm text-danger">{logoError}</p> : null}
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" type="submit">Save general settings</Button>
            <Button onClick={() => void state.downloadBackup()}>Download JSON backup</Button>
            <Button onClick={() => void state.restoreBackup()}>Restore backup</Button>
          </div>
        </form>
      ) : null}
      {tab === 'Catalog' ? <CatalogEditor /> : null}
      {tab === 'Transmutation' ? <TransmutationBuilder /> : null}
      {tab === 'Representations' ? <GradeScaleEditor /> : null}
      {tab === 'Templates' ? <TemplateEditor /> : null}
    </div>
  );
}

function LogoField({ label, value, onChange, onError }: { label: string; value: string; onChange: (value: string) => void; onError: (message: string) => void }) {
  return (
    <Field label={label}>
      <div className="flex flex-wrap items-center gap-3">
        {value ? <img src={value} alt="" className="h-16 w-16 rounded-md border border-line bg-surface object-contain" /> : <div className="flex h-16 w-16 items-center justify-center rounded-md border border-dashed border-line text-xs text-brass">None</div>}
        <input
          className={controlClass}
          type="file"
          accept="image/png,image/jpeg"
          aria-label={label}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file) return;
            if (file.type !== 'image/png' && file.type !== 'image/jpeg') {
              onError('Choose a PNG or JPEG logo.');
              return;
            }
            if (file.size > 1_500_000) {
              onError('Use a logo under 1.5 MB.');
              return;
            }
            const reader = new FileReader();
            reader.onload = () => {
              onError('');
              onChange(typeof reader.result === 'string' ? reader.result : '');
            };
            reader.readAsDataURL(file);
          }}
        />
        {value ? <Button onClick={() => onChange('')}>Remove</Button> : null}
      </div>
    </Field>
  );
}
