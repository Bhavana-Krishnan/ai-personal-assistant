import React, { useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { fmtQty, inr, listText, nextFriday, quickCommerceText, type GroceryList } from "@veda/core";
import { useApp, useData } from "../../src/state/AppContext";
import { Banner, Button, Check, Divider, Empty, Field, IconButton, Meter, Muted, Row, Screen, Section, Segmented, Sheet, T } from "../../src/ui/kit";
import { ShareBar } from "../../src/ui/ShareBar";
import { space, useTheme } from "../../src/ui/theme";

type Tab = "weekly" | "monthly" | "pantry";

export default function Groceries() {
  const app = useApp();
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(params.tab === "monthly" ? "monthly" : params.tab === "pantry" ? "pantry" : "weekly");
  const fri = nextFriday(app.veda.today());
  const month = app.veda.today().slice(0, 7);
  const [data] = useData(async (v) => ({
    weekly: (await v.lists("weekly_veg")).find((l) => l.period === fri && l.status !== "done") ?? null,
    monthly: (await v.lists("monthly")).find((l) => l.period === month && l.status !== "done") ?? null,
    pantry: await v.pantry(),
    budget: await v.budget(),
  }), [fri, month]);
  const [spend, setSpend] = useState("");
  const [shop, setShop] = useState("");

  if (!data) return <Screen><View /></Screen>;
  const p = app.profile.budgets;

  return (
    <Screen>
      <T v="h1">Groceries</T>
      <View style={{ marginTop: space.m }}>
        <Meter value={data.budget.spent} max={data.budget.budget} label={`${inr(data.budget.spent)} spent this month`} sub={`budget ${inr(data.budget.budget)}`} />
      </View>
      <View style={{ marginTop: space.l }}>
        <Segmented options={[{ key: "weekly", label: "Friday veggies" }, { key: "monthly", label: "Monthly" }, { key: "pantry", label: "At home" }]} value={tab} onChange={setTab} />
      </View>

      {tab === "weekly" && <ListView list={data.weekly} budget={p.weeklyVegInr} title={`For the week from Friday ${fri.slice(8)}/${fri.slice(5, 7)}`} build={() => app.veda.buildWeeklyVeg(fri)} />}
      {tab === "monthly" && <ListView list={data.monthly} budget={p.monthlyGroceryInr} title="This month's stock-up" build={() => app.veda.buildMonthly()} />}
      {tab === "pantry" && <PantryView />}

      <Section title="Log a spend">
        <View style={{ flexDirection: "row", gap: space.s }}>
          <View style={{ flex: 2 }}><Field value={spend} onChangeText={setSpend} keyboardType="number-pad" placeholder="Amount ₹" /></View>
          <View style={{ flex: 3 }}><Field value={shop} onChangeText={setShop} placeholder="Shop or app (optional)" /></View>
        </View>
        <Button small label="Add spend" disabled={!(Number(spend) > 0)} style={{ alignSelf: "flex-start" }}
          onPress={async () => { await app.veda.logSpend(Number(spend), shop.trim() || undefined); setSpend(""); setShop(""); app.refresh(); }} />
      </Section>
    </Screen>
  );
}

function ListView({ list, budget, title, build }: { list: GroceryList | null; budget: number; title: string; build: () => Promise<GroceryList> }) {
  const app = useApp();
  const t = useTheme();
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [qty, setQty] = useState("");
  const [price, setPrice] = useState("");
  const [paid, setPaid] = useState("");

  const regenerate = async () => { setBusy(true); try { await build(); app.refresh(); } finally { setBusy(false); } };
  const save = async (l: GroceryList) => { await app.veda.saveList(l); app.refresh(); };

  if (!list) {
    return (
      <Section title={title}>
        <Empty icon="basket-outline" title="No list yet" body={`VEDA builds it from your household, what's at home and your planned meals, inside ${inr(budget)}.`}
          action={<Button kind="accent" label="Make the list" busy={busy} onPress={regenerate} />} />
      </Section>
    );
  }

  const left = list.items.filter((i) => !i.bought).length;
  const over = list.estTotal > list.budget;

  return (
    <Section title={title} action={<Button small kind="quiet" icon="refresh" label="Rebuild" busy={busy} onPress={regenerate} />}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: space.s }}>
        <T v="small" color={over ? t.bad : t.good} style={{ fontWeight: "700" }}>Estimated {inr(list.estTotal)} of {inr(list.budget)}</T>
        <Muted>{left} to buy</Muted>
      </View>
      {list.cuts.length ? <Banner tone={over ? "bad" : "warn"} text={`To stay in budget: ${list.cuts.join("; ")}.`} /> : null}
      <Sheet style={{ marginTop: space.m }}>
        {list.items.map((i, n) => (
          <View key={`${i.name}-${n}`}>
            {n > 0 ? <Divider /> : null}
            <Row
              left={<Check on={i.bought} label={`Bought ${i.name}`} onPress={() => save({ ...list, items: list.items.map((x, k) => (k === n ? { ...x, bought: !x.bought } : x)) })} />}
              title={i.name} subtitle={[fmtQty(i.qty, i.unit), i.reason].filter(Boolean).join(" · ")} done={i.bought}
              right={<View style={{ flexDirection: "row", alignItems: "center" }}><Muted>{i.estPrice ? inr(i.estPrice) : ""}</Muted><IconButton icon="close" size={18} label={`Remove ${i.name}`} onPress={() => save({ ...list, items: list.items.filter((_, k) => k !== n) })} /></View>}
            />
          </View>
        ))}
      </Sheet>
      <View style={{ flexDirection: "row", gap: space.s, marginTop: space.m }}>
        <View style={{ flex: 3 }}><Field value={name} onChangeText={setName} placeholder="Add item" /></View>
        <View style={{ flex: 2 }}><Field value={qty} onChangeText={setQty} placeholder="1 kg" /></View>
        <View style={{ flex: 2 }}><Field value={price} onChangeText={setPrice} keyboardType="number-pad" placeholder="₹" /></View>
      </View>
      <Button small kind="quiet" icon="add" label="Add" style={{ alignSelf: "flex-start" }} disabled={!name.trim()} onPress={async () => {
        const m = /([\d.]+)\s*(\w+)?/.exec(qty);
        await save({ ...list, items: [...list.items, { name: name.trim(), qty: m ? Number(m[1]) : 1, unit: m?.[2] ?? "pc", category: "other", estPrice: Number(price) || 0, bought: false, reason: "you added" }] });
        setName(""); setQty(""); setPrice("");
      }} />

      <ShareBar text={listText(list)} subject={title} extra={{ label: "Copy for Blinkit / Zepto", text: quickCommerceText(list) }} />

      <Section title="Done shopping?">
        <View style={{ flexDirection: "row", gap: space.s, alignItems: "flex-start" }}>
          <View style={{ flex: 1 }}><Field value={paid} onChangeText={setPaid} keyboardType="number-pad" placeholder={`Paid ₹ (estimate ${inr(list.items.filter((i) => i.bought).reduce((s, i) => s + i.estPrice, 0))})`} /></View>
          <Button label="Finish" disabled={!list.items.some((i) => i.bought)} onPress={async () => { await app.veda.markListBought(list.id, Number(paid) || undefined); setPaid(""); app.refresh(); }} />
        </View>
        <Muted v="tiny">Ticked items go into "At home" and the amount is added to this month's spend.</Muted>
      </Section>
    </Section>
  );
}

function PantryView() {
  const app = useApp();
  const [items] = useData((v) => v.pantry());
  const [name, setName] = useState("");
  const [qty, setQty] = useState("");
  return (
    <Section title="At home">
      <Sheet>
        {!items?.length ? <Empty icon="home-outline" title="Nothing tracked yet" body="Finish a shopping list or add items here. Lists skip what you already have." /> :
          items.map((p, n) => (
            <View key={p.id}>
              {n > 0 ? <Divider /> : null}
              <Row title={p.name} subtitle={fmtQty(p.qty, p.unit)}
                right={<View style={{ flexDirection: "row" }}>
                  <IconButton icon="remove-circle-outline" label={`Less ${p.name}`} onPress={async () => { await app.veda.setPantry(p.name, Math.max(0, +(p.qty / 2).toFixed(2)), p.unit, p.category); app.refresh(); }} />
                  <IconButton icon="trash-outline" label={`Used up ${p.name}`} onPress={async () => { await app.veda.setPantry(p.name, 0, p.unit); app.refresh(); }} />
                </View>} />
            </View>
          ))}
      </Sheet>
      <View style={{ flexDirection: "row", gap: space.s, marginTop: space.m }}>
        <View style={{ flex: 3 }}><Field value={name} onChangeText={setName} placeholder="Item, e.g. Toor dal" /></View>
        <View style={{ flex: 2 }}><Field value={qty} onChangeText={setQty} placeholder="2 kg" /></View>
      </View>
      <Button small kind="quiet" icon="add" label="Add to pantry" style={{ alignSelf: "flex-start" }} disabled={!name.trim()} onPress={async () => {
        const m = /([\d.]+)\s*(\w+)?/.exec(qty);
        await app.veda.setPantry(name.trim(), m ? Number(m[1]) : 1, m?.[2] ?? "pc");
        setName(""); setQty(""); app.refresh();
      }} />
    </Section>
  );
}
