import { useEffect, useState } from 'react';
import api from '@/api/client';
import { toast } from 'sonner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/Switch';

type SnapshotSettings = { enabled: boolean; opening_time: string; closing_time: string; timezone: string };
const defaults: SnapshotSettings = { enabled: true, opening_time: '00:00', closing_time: '23:59', timezone: 'Africa/Kinshasa' };

export default function InventorySnapshotSettings() {
  const [settings, setSettings] = useState<SnapshotSettings>(defaults);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    api.get('/inventory-report/snapshots/settings')
      .then(({ data }) => setSettings({ ...defaults, ...data }))
      .catch((error) => toast.error(error?.response?.data?.detail || 'Impossible de charger les horaires des inventaires.'))
      .finally(() => setLoading(false));
  }, []);
  const save = async () => {
    const valid = (v: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
    if (!valid(settings.opening_time) || !valid(settings.closing_time)) {
      toast.error('Veuillez saisir des heures valides au format HH:MM.'); return;
    }
    setSaving(true);
    try {
      const { data } = await api.put('/inventory-report/snapshots/settings', settings);
      setSettings({ ...defaults, ...data.settings });
      toast.success(data.message || 'Paramètres sauvegardés avec succès.');
    } catch (error: any) {
      toast.error(error?.response?.data?.detail || 'Échec de sauvegarde des paramètres.');
    } finally { setSaving(false); }
  };
  return <Card>
    <CardHeader><CardTitle>Inventaires automatiques du stock</CardTitle><CardDescription>Configurez les heures de photographie du stock pour cette branche. Chaque inventaire conserve les quantités et les prix au moment de la capture.</CardDescription></CardHeader>
    <CardContent className="space-y-6">
      {loading ? <p className="text-sm text-muted-foreground">Chargement des paramètres…</p> : <>
        <div className="flex items-center justify-between rounded-lg border p-4"><div><Label htmlFor="snapshot-enabled">Activer les inventaires automatiques</Label><p className="text-sm text-muted-foreground">Le serveur vérifie les horaires toutes les 30 secondes.</p></div><Switch id="snapshot-enabled" checked={settings.enabled} onCheckedChange={(enabled) => setSettings(s => ({ ...s, enabled }))} /></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2"><Label htmlFor="snapshot-opening">Heure de l'inventaire d'ouverture</Label><Input id="snapshot-opening" type="time" value={settings.opening_time} onChange={e => setSettings(s => ({ ...s, opening_time: e.target.value }))} /><p className="text-xs text-muted-foreground">Stock existant au début de la journée.</p></div>
          <div className="space-y-2"><Label htmlFor="snapshot-closing">Heure de l'inventaire de clôture</Label><Input id="snapshot-closing" type="time" value={settings.closing_time} onChange={e => setSettings(s => ({ ...s, closing_time: e.target.value }))} /><p className="text-xs text-muted-foreground">Stock restant après les opérations de la journée.</p></div>
          <div className="space-y-2 sm:col-span-2"><Label htmlFor="snapshot-timezone">Fuseau horaire</Label><Input id="snapshot-timezone" value={settings.timezone} onChange={e => setSettings(s => ({ ...s, timezone: e.target.value }))} /><p className="text-xs text-muted-foreground">Par défaut : Africa/Kinshasa.</p></div>
        </div>
        <div className="flex justify-end"><Button onClick={save} disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer les paramètres'}</Button></div>
      </>}
    </CardContent>
  </Card>;
}
