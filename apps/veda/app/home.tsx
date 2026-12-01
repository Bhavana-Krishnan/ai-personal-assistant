import React, { useState } from "react";
import { goBack } from "../src/ui/nav";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { daysUntil, helperMonth, inr, weekdayOf, type AttendanceStatus, type Bill } from "@veda/core";
import { useApp, useData } from "../src/state/AppContext";
import { Banner, Button, Check, Chip, Divider, Empty, Field, IconButton, Muted, Row, Screen, Section, Segmented, Sheet, T } from "../src/ui/kit";
import { space, useTheme } from "../src/ui/theme";

type Tab = "bills" | "help" | "meds";
const CATS: Bill["category"][] = ["electricity", "water", "gas", "rent", "maintenance", "school", "insurance", "mobile", "internet", "dth", "emi", "subscription", "other"];
const CAT_LABEL: Record<string, string> = { electricity: "Electricity", water: "Water", gas: "Gas cylinder", rent: "Rent", maintenance: "Maintenance", school: "School fees", insurance: "Insurance", mobile: "Mobile", internet: "Internet", dth: "DTH", emi: "EMI", subscription: "Subscription", other: "Other" };

export default function Home() {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("bills");
  return (
    <Screen>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <IconButton icon="chevron-back" label="Back" onPress={() => goBack(router, "/more")} />
        <T v="h1">Home</T>
      </View>
      <Muted>Bills, household help and family medicines, with reminders on this device.</Muted>
      <View style={{ marginTop: space.l }}>
        <Segmented options={[{ key: "bills", label: "Bills" }, { key: "help", label: "Household help" }, { key: "meds", label: "Medicines" }]} value={tab} onChange={setTab} />
      </View>
      {tab === "bills" && <Bills />}
      {tab === "help" && <Help />}
      {tab === "meds" && <Meds />}
    </Screen>
  );
}

function Bills() {
  const app = useApp();
  const t = useTheme();
  const today = app.veda.today();
  const [bills] = useData((v) => v.life.bills());
  const [name, setName] = useState("");
  const [cat, setCat] = useState<Bill["category"]>("electricity");
  const [amount, setAmount] = useState("");
  const [due, setDue] = useState("");
  const [repeat, setRepeat] = useState<Bill["repeat"]>("monthly");

  const add = async () => {
    await app.veda.life.addBill({ name: name.trim() || CAT_LABEL[cat]!, category: cat, amountInr: Number(amount) || null, nextDue: due, repeat });
    setName(""); setAmount(""); setDue(""); app.refresh();
  };
  const dueSoon = (bills ?? []).filter((b) => daysUntil(today, b.nextDue) <= 7);
  const monthTotal = (bills ?? []).filter((b) => b.nextDue.startsWith(today.slice(0, 7))).reduce((s, b) => s + (b.amountInr ?? 0), 0);

  return (
    <>
      <Section title="Due soon" action={<Muted>{monthTotal ? `${inr(monthTotal)} due this month` : ""}</Muted>}>
        <Sheet>
          {!bills?.length ? <Empty icon="receipt-outline" title="No bills yet" body="Add electricity, rent, school fees, gas cylinder, recharges or EMIs. VEDA reminds you before each one." /> :
            (dueSoon.length ? dueSoon : bills.slice(0, 3)).map((b, n) => {
              const d = daysUntil(today, b.nextDue);
              return (
                <View key={b.id}>
                  {n > 0 ? <Divider /> : null}
                  <Row title={b.name} subtitle={[b.amountInr ? inr(b.amountInr) : null, d < 0 ? `${-d} days overdue` : d === 0 ? "due today" : `due in ${d} day${d > 1 ? "s" : ""} (${b.nextDue})`, b.autopay ? "autopay" : null].filter(Boolean).join(" · ")}
                    right={<Button small kind={d <= 0 ? "accent" : "quiet"} label="Paid" onPress={async () => { await app.veda.life.payBill(b.id); app.refresh(); }} />} />
                </View>
              );
            })}
        </Sheet>
      </Section>
      {bills && bills.length > dueSoon.length && (
        <Section title="All bills">
          <Sheet>
            {bills.map((b, n) => (
              <View key={b.id}>
                {n > 0 ? <Divider /> : null}
                <Row title={b.name} subtitle={`${CAT_LABEL[b.category]} · next ${b.nextDue} · ${b.repeat}${b.amountInr ? ` · ${inr(b.amountInr)}` : ""}`}
                  right={<IconButton icon="trash-outline" size={18} label={`Remove ${b.name}`} onPress={async () => { await app.veda.life.removeBill(b.id); app.refresh(); }} />} />
              </View>
            ))}
          </Sheet>
        </Section>
      )}
      <Section title="Add a bill">
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.s, marginBottom: space.m }}>
          {CATS.map((c) => <Chip key={c} label={CAT_LABEL[c]!} on={cat === c} onPress={() => setCat(c)} />)}
        </View>
        <Field value={name} onChangeText={setName} placeholder={`Name (e.g. ${cat === "electricity" ? "BESCOM" : CAT_LABEL[cat]})`} />
        <View style={{ flexDirection: "row", gap: space.s }}>
          <View style={{ flex: 1 }}><Field value={amount} onChangeText={setAmount} keyboardType="number-pad" placeholder="Amount ₹ (optional)" /></View>
          <View style={{ flex: 1 }}><Field value={due} onChangeText={setDue} placeholder="Next due YYYY-MM-DD" /></View>
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.s, marginBottom: space.m }}>
          {(["monthly", "bimonthly", "quarterly", "yearly", "once"] as Bill["repeat"][]).map((r) => <Chip key={r} label={r[0]!.toUpperCase() + r.slice(1)} on={repeat === r} onPress={() => setRepeat(r)} />)}
        </View>
        <Button label="Add bill" disabled={!/^\d{4}-\d{2}-\d{2}$/.test(due)} onPress={add} />
        <Muted v="tiny" style={{ marginTop: space.s, color: t.muted }}>Or just say it: "school fees of ₹18,000 due on 10 January, every quarter".</Muted>
      </Section>
    </>
  );
}

function Help() {
  const app = useApp();
  const today = app.veda.today();
  const month = today.slice(0, 7);
  const [helpers] = useData((v) => v.life.helpers());
  const [name, setName] = useState("");
  const [role, setRole] = useState<"maid" | "cook" | "driver" | "nanny" | "other">("maid");
  const [salary, setSalary] = useState("");
  const [payDay, setPayDay] = useState("1");
  const [advance, setAdvance] = useState<Record<string, string>>({});

  const mark = async (id: string, s: AttendanceStatus) => { await app.veda.life.markAttendance(id, s); app.refresh(); };

  return (
    <>
      <Section title="Today">
        {!helpers?.length ? <Sheet><Empty icon="people-outline" title="No household help added" body="Add your maid, cook, driver or nanny to track attendance, leave, advances and salary." /></Sheet> :
          helpers.map((h) => {
            const todays = h.attendance.find((a) => a.date === today)?.status;
            const m = helperMonth(h, month);
            return (
              <Sheet key={h.id} style={{ marginBottom: space.m, paddingVertical: space.m }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <View><T style={{ fontWeight: "700" }}>{h.name}</T><Muted v="tiny">{h.role} · {inr(h.salaryInr)}/month · paid on the {h.payDay}</Muted></View>
                  <IconButton icon="trash-outline" size={18} label={`Remove ${h.name}`} onPress={async () => { await app.veda.life.removeHelper(h.id); app.refresh(); }} />
                </View>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.s, marginTop: space.m }}>
                  {(["present", "half", "absent", "leave"] as AttendanceStatus[]).map((s) => <Chip key={s} label={s === "half" ? "Half day" : s[0]!.toUpperCase() + s.slice(1)} on={todays === s} onPress={() => mark(h.id, s)} />)}
                </View>
                <Divider />
                <View style={{ marginTop: space.m, gap: 2 }}>
                  <T v="small">This month: {m.present} present, {m.half} half, {m.absent + m.leave} off ({h.paidLeavesPerMonth} paid leaves allowed)</T>
                  <T v="small" style={{ fontWeight: "700" }}>Payable: {inr(m.payable)}{m.advances ? ` after ${inr(m.advances)} advance` : ""}{m.unpaidDays ? ` (${m.unpaidDays} unpaid day${m.unpaidDays === 1 ? "" : "s"} deducted)` : ""}</T>
                </View>
                <View style={{ flexDirection: "row", gap: space.s, marginTop: space.m, alignItems: "flex-start", flexWrap: "wrap" }}>
                  {m.paid ? <Muted>Paid for {month}</Muted> : <Button small kind="accent" label={`Pay ${inr(m.payable)}`} onPress={async () => { await app.veda.life.paySalary(h.id, month); app.refresh(); }} />}
                  <View style={{ width: 130 }}><Field value={advance[h.id] ?? ""} onChangeText={(v) => setAdvance({ ...advance, [h.id]: v })} keyboardType="number-pad" placeholder="Advance ₹" /></View>
                  <Button small kind="quiet" label="Add advance" disabled={!(Number(advance[h.id]) > 0)} onPress={async () => { await app.veda.life.addAdvance(h.id, Number(advance[h.id])); setAdvance({ ...advance, [h.id]: "" }); app.refresh(); }} />
                </View>
              </Sheet>
            );
          })}
      </Section>
      <Section title="Add household help">
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.s, marginBottom: space.m }}>
          {(["maid", "cook", "driver", "nanny", "other"] as const).map((r) => <Chip key={r} label={r[0]!.toUpperCase() + r.slice(1)} on={role === r} onPress={() => setRole(r)} />)}
        </View>
        <View style={{ flexDirection: "row", gap: space.s }}>
          <View style={{ flex: 2 }}><Field value={name} onChangeText={setName} placeholder="Name" /></View>
          <View style={{ flex: 2 }}><Field value={salary} onChangeText={setSalary} keyboardType="number-pad" placeholder="Salary ₹/month" /></View>
          <View style={{ flex: 1 }}><Field value={payDay} onChangeText={setPayDay} keyboardType="number-pad" placeholder="Pay day" /></View>
        </View>
        <Button label="Add" disabled={!name.trim() || !(Number(salary) > 0)} onPress={async () => { await app.veda.life.addHelper({ name, role, salaryInr: Number(salary), payDay: Number(payDay) || 1 }); setName(""); setSalary(""); app.refresh(); }} />
      </Section>
    </>
  );
}

function Meds() {
  const app = useApp();
  const today = app.veda.today();
  const wd = weekdayOf(today);
  const [meds] = useData((v) => v.life.meds());
  const [person, setPerson] = useState("");
  const [medicine, setMedicine] = useState("");
  const [times, setTimes] = useState("08:00, 20:00");
  const [notes, setNotes] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const todays = (meds ?? []).filter((m) => !m.days.length || m.days.includes(wd)).flatMap((m) => m.times.map((time) => ({ m, time }))).sort((a, b) => a.time.localeCompare(b.time));

  return (
    <>
      <Banner text="For reminders only. Enter medicines and times exactly as the doctor prescribed. VEDA never suggests medicines or doses." />
      <Section title="Today">
        <Sheet>
          {!todays.length ? <Empty icon="medkit-outline" title="No reminders" body="Add medicines family members already take, like Appa's 8 am tablet." /> :
            todays.map(({ m, time }, n) => {
              const given = m.log.some((l) => l.date === today && l.time === time);
              return (
                <View key={`${m.id}-${time}`}>
                  {n > 0 ? <Divider /> : null}
                  <Row left={<Check on={given} label={`Given ${m.medicine} at ${time}`} onPress={async () => { if (!given) { await app.veda.life.markMedGiven(m.id, time); app.refresh(); } }} />}
                    title={`${time}  ${m.person}: ${m.medicine}`} subtitle={m.notes} done={given} />
                </View>
              );
            })}
        </Sheet>
      </Section>
      {meds && meds.length > 0 && (
        <Section title="All reminders">
          <Sheet>
            {meds.map((m, n) => (
              <View key={m.id}>
                {n > 0 ? <Divider /> : null}
                <Row title={`${m.person}: ${m.medicine}`} subtitle={m.times.join(", ") + (m.notes ? ` · ${m.notes}` : "")}
                  right={<Button small kind="quiet" label="Stop" onPress={async () => { await app.veda.life.stopMed(m.id); app.refresh(); }} />} />
              </View>
            ))}
          </Sheet>
        </Section>
      )}
      <Section title="Add a reminder">
        <View style={{ flexDirection: "row", gap: space.s }}>
          <View style={{ flex: 1 }}><Field value={person} onChangeText={setPerson} placeholder="For (e.g. Appa)" /></View>
          <View style={{ flex: 2 }}><Field value={medicine} onChangeText={setMedicine} placeholder="Medicine, as prescribed" /></View>
        </View>
        <View style={{ flexDirection: "row", gap: space.s }}>
          <View style={{ flex: 1 }}><Field value={times} onChangeText={setTimes} placeholder="Times, e.g. 08:00, 20:00" /></View>
          <View style={{ flex: 1 }}><Field value={notes} onChangeText={setNotes} placeholder="Notes (e.g. after food)" /></View>
        </View>
        {err ? <Banner tone="bad" text={err} /> : null}
        <Button label="Add reminder" disabled={!person.trim() || !medicine.trim()} onPress={async () => {
          try { await app.veda.life.addMed({ person, medicine, times: times.split(/[,\s]+/), notes: notes || undefined }); setPerson(""); setMedicine(""); setNotes(""); setErr(null); app.refresh(); }
          catch (e: any) { setErr(e?.message ?? String(e)); }
        }} />
      </Section>
    </>
  );
}
