// DEMANDES — les questionnaires reçus depuis herprocess.fr/decouverte.html (table discovery_responses).
// Nina voit chaque demande, appelle en un clic, note où elle en est (statut + note) et peut supprimer.
// Lecture, mise à jour et suppression réservées à son compte (règles RLS de supabase-discovery_responses-v2.sql).
import { useState, useEffect, useCallback } from "react";
import { C } from "./theme.js";
import { Card, Btn, Badge, SectionTitle, Segmented, TA, Spinner } from "./ui.jsx";

export const DEMANDE_STATUTS = [
  ["nouvelle", "À rappeler", C.orange],
  ["rappelee", "Rappelée", C.blue],
  ["rdv_pris", "RDV pris", C.green],
  ["pas_interessee", "Pas intéressée", C.textMuted],
];
const statutOf = (k) => DEMANDE_STATUTS.find(([v]) => v === k) || DEMANDE_STATUTS[0];

const fmtDateHeure = (iso) => new Date(iso).toLocaleString("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const telHref = (p) => "tel:" + String(p || "").replace(/[^+0-9]/g, "");

// Nombre de demandes à rappeler, pour la pastille du menu
export const useDemandesCount = (supabase) => {
  const [count, setCount] = useState(0);
  useEffect(() => {
    supabase.from("discovery_responses").select("id", { count: "exact", head: true }).eq("status", "nouvelle")
      .then(({ count: n, error }) => { if (!error) setCount(n || 0); });
  }, [supabase]);
  return [count, setCount];
};

const Ligne = ({ label, value }) => {
  if (!value || (Array.isArray(value) && !value.length)) return null;
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ fontSize: 12, color: C.textMuted, fontWeight: 650, letterSpacing: "0.06em", textTransform: "uppercase", marginBottom: 3 }}>{label}</div>
      <div style={{ fontSize: 15, lineHeight: 1.45, whiteSpace: "pre-wrap" }}>{Array.isArray(value) ? value.join(" · ") : value}</div>
    </div>
  );
};

const DemandeCard = ({ d, onSave, onDelete }) => {
  const [open, setOpen] = useState(d.status === "nouvelle");
  const [note, setNote] = useState(d.coach_note || "");
  const [busy, setBusy] = useState(false);
  const [, label, color] = statutOf(d.status);
  const source = d.source === "Autre" && d.source_other ? `Autre : ${d.source_other}` : d.source;
  const save = async (fields) => { setBusy(true); await onSave(d, fields); setBusy(false); };

  return (
    <Card style={{ padding: 0, overflow: "hidden" }}>
      <button onClick={() => setOpen(!open)} aria-expanded={open} style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "16px 18px", background: "none", border: "none", cursor: "pointer", fontFamily: "inherit", color: C.white, textAlign: "left" }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 17 }}>{d.first_name}</div>
          <div style={{ fontSize: 13, color: C.textMuted, marginTop: 2 }}>{fmtDateHeure(d.created_at)}{d.start_when ? ` · ${d.start_when}` : ""}</div>
        </div>
        <Badge color={color}>{label}</Badge>
      </button>
      {open && (
        <div style={{ padding: "0 18px 18px", borderTop: `1px solid ${C.border}` }}>
          <div style={{ paddingTop: 14 }}>
            {d.phone
              ? <a href={telHref(d.phone)} style={{ display: "inline-flex", alignItems: "center", gap: 8, minHeight: 44, padding: "10px 16px", borderRadius: 12, background: C.cherry, color: C.brandCream, fontWeight: 650, textDecoration: "none", marginBottom: 14 }}>Appeler {d.phone}</a>
              : <div style={{ fontSize: 14, color: C.textMuted, marginBottom: 14 }}>Pas de numéro (demande envoyée avant l'ajout du téléphone).</div>}
            <Ligne label="Priorités" value={d.priorities} />
            <Ligne label="Autre priorité" value={d.priorities_other} />
            <Ligne label="Déjà essayé" value={d.tried} />
            <Ligne label="Autre chose essayée" value={d.tried_other} />
            <Ligne label="Ce qui a aidé ou manqué" value={d.tried_details} />
            <Ligne label="Besoins" value={d.needs} />
            <Ligne label="Quand commencer" value={d.start_when} />
            <Ligne label="M'a connue par" value={source} />
            <Ligne label="Son message" value={d.message} />
          </div>
          <div style={{ fontSize: 12, color: C.textMuted, fontWeight: 650, letterSpacing: "0.06em", textTransform: "uppercase", margin: "6px 0 8px" }}>Où tu en es</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
            {DEMANDE_STATUTS.map(([k, l, col]) => (
              <button key={k} disabled={busy} onClick={() => k !== d.status && save({ status: k })} style={{ minHeight: 40, padding: "8px 14px", borderRadius: 10, fontFamily: "inherit", fontSize: 14, fontWeight: 600, cursor: busy ? "wait" : "pointer", border: `1.5px solid ${k === d.status ? col : C.border}`, background: k === d.status ? col + "1a" : C.card, color: k === d.status ? col : C.textMuted }}>{l}</button>
            ))}
          </div>
          <TA label="Ta note" value={note} onChange={e => setNote(e.target.value)} placeholder="Ex. : rappelée mardi, rappeler en janvier…" maxLength={2000} />
          <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
            <Btn small disabled={busy || note === (d.coach_note || "")} onClick={() => save({ coach_note: note })}>Enregistrer la note</Btn>
            <Btn small variant="danger" disabled={busy} onClick={() => { if (window.confirm(`Supprimer la demande de ${d.first_name} ? Elle sera effacée pour de bon.`)) onDelete(d); }}>Supprimer</Btn>
          </div>
        </div>
      )}
    </Card>
  );
};

export const DemandesPage = ({ supabase, onCountChange }) => {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("nouvelle");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    const { data, error: e } = await supabase.from("discovery_responses").select("*").order("created_at", { ascending: false }).limit(500);
    if (e) setError(e.code === "42703" || /column/i.test(e.message || "")
      ? "La base n'est pas encore à jour : lance d'abord la commande SQL « supabase-discovery_responses-v2.sql » dans Supabase."
      : "Impossible de charger les demandes : " + e.message);
    else setRows(data || []);
    setLoading(false);
  }, [supabase]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { onCountChange?.(rows.filter(r => r.status === "nouvelle").length); }, [rows, onCountChange]);

  const onSave = async (d, fields) => {
    const patch = { ...fields, ...(fields.status ? { status_updated_at: new Date().toISOString() } : {}) };
    const { error: e } = await supabase.from("discovery_responses").update(patch).eq("id", d.id);
    if (e) { alert("Pas enregistré : " + e.message); return; }
    setRows(rs => rs.map(r => r.id === d.id ? { ...r, ...patch } : r));
  };
  const onDelete = async (d) => {
    const { error: e } = await supabase.from("discovery_responses").delete().eq("id", d.id);
    if (e) { alert("Pas supprimée : " + e.message); return; }
    setRows(rs => rs.filter(r => r.id !== d.id));
  };

  const counts = Object.fromEntries(DEMANDE_STATUTS.map(([k]) => [k, rows.filter(r => r.status === k).length]));
  const shown = filter === "toutes" ? rows : rows.filter(r => r.status === filter);
  const options = [...DEMANDE_STATUTS.map(([k, l]) => [k, `${l} (${counts[k]})`]), ["toutes", `Toutes (${rows.length})`]];

  return (
    <div style={{ maxWidth: 760 }}>
      <SectionTitle title="Demandes" subtitle="Les questionnaires remplis sur herprocess.fr, avant l'appel découverte." />
      <Segmented options={options} active={filter} onChange={setFilter} />
      {loading ? <div style={{ padding: 40, display: "flex", justifyContent: "center" }}><Spinner /></div>
        : error ? <Card><div style={{ color: C.red, fontSize: 15 }}>{error}</div><Btn small variant="secondary" style={{ marginTop: 12 }} onClick={load}>Réessayer</Btn></Card>
        : shown.length === 0 ? <Card><div style={{ color: C.textMuted, fontSize: 15 }}>{filter === "nouvelle" ? "Aucune demande à rappeler. 🎉" : "Aucune demande ici."}</div></Card>
        : <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>{shown.map(d => <DemandeCard key={d.id} d={d} onSave={onSave} onDelete={onDelete} />)}</div>}
    </div>
  );
};
