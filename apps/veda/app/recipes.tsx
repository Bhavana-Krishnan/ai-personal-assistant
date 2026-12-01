import React, { useState } from "react";
import { goBack } from "../src/ui/nav";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { ageInMonths, nextFriday, recipesFromPantry, type Recipe } from "@veda/core";
import { useApp, useData } from "../src/state/AppContext";
import { Banner, Button, Chip, Divider, Empty, Field, IconButton, Muted, Screen, Section, Sheet, T } from "../src/ui/kit";
import { ShareBar } from "../src/ui/ShareBar";
import { space } from "../src/ui/theme";

export default function Recipes() {
  const app = useApp();
  const router = useRouter();
  const [data] = useData(async (v) => ({ pantry: await v.pantry(), baby: (await v.babies())[0] }));
  const [ask, setAsk] = useState("");
  const [recipes, setRecipes] = useState<Recipe[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  async function suggest(extra?: string) {
    setBusy(true); setErr(null); setNote(null);
    try {
      const p = app.profile;
      const b = app.settings.modules.includes("baby") ? data?.baby : undefined;
      setRecipes(await recipesFromPantry(await app.jobCtx(), {
        pantry: (data?.pantry ?? []).map((x) => `${x.name} (${x.qty} ${x.unit})`), diet: p.household.diet, region: p.household.region,
        babyMonths: b ? ageInMonths(b.dob, app.veda.today()) : null, allergies: b?.allergies, ask: extra ?? (ask || undefined),
      }));
    } catch (e: any) { setErr(e?.message ?? String(e)); }
    finally { setBusy(false); }
  }

  async function addMissing(r: Recipe) {
    const fri = nextFriday(app.veda.today());
    const list = (await app.veda.lists("weekly_veg")).find((l) => l.period === fri && l.status !== "done") ?? (await app.veda.buildWeeklyVeg(fri));
    for (const m of r.missing) list.items.push({ name: m, qty: 1, unit: "pc", category: "other", estPrice: 0, bought: false, reason: `for ${r.name}` });
    await app.veda.saveList(list); app.refresh();
    setNote(`Added ${r.missing.length} item${r.missing.length > 1 ? "s" : ""} to Friday's list.`);
  }

  async function planIt(r: Recipe) {
    await app.veda.saveMeal(app.veda.today(), "dinner", r.forWho === "baby" ? "baby" : "family", [r.name, ...r.uses]);
    app.refresh(); setNote(`${r.name} planned for tonight.`);
  }

  return (
    <Screen>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <IconButton icon="chevron-back" label="Back" onPress={() => goBack(router, "/more")} />
        <T v="h1">What can I cook?</T>
      </View>
      <Muted>Ideas from what's already at home, for your diet{data?.baby ? " and the baby" : ""}.</Muted>
      {data && !data.pantry.length ? <Banner tone="warn" text="Nothing is tracked at home yet. Finish a grocery list or add items in Groceries → At home for better ideas." /> : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.s, marginTop: space.l }}>
        {["Quick dinner in 20 minutes", "Tiffin box for tomorrow", "Use up vegetables", "Something for the baby"].map((q) => <Chip key={q} label={q} onPress={() => { setAsk(q); suggest(q); }} />)}
      </View>
      <Field value={ask} onChangeText={setAsk} placeholder="Anything specific? e.g. no rice tonight" style={{ marginTop: space.m }} />
      <Button kind="accent" icon="restaurant-outline" label="Suggest recipes" busy={busy} onPress={() => suggest()} />
      {err ? <Banner tone="bad" text={err} /> : null}
      {note ? <Banner text={note} /> : null}
      {recipes && (
        <Section title="Ideas">
          {!recipes.length ? <Empty icon="restaurant-outline" title="No ideas came back" body="Try again, or add more items to At home." /> :
            recipes.map((r) => (
              <Sheet key={r.name} style={{ marginBottom: space.m, paddingVertical: space.m }}>
                <T v="h2">{r.name}</T>
                <Muted v="tiny">{r.minutes} min · {r.forWho === "both" ? "family and baby" : r.forWho}{r.missing.length ? ` · need: ${r.missing.join(", ")}` : " · nothing to buy"}</Muted>
                <Divider />
                {r.steps.map((s, i) => <T key={i} v="small" style={{ marginTop: 4 }}>{i + 1}. {s}</T>)}
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.s, marginTop: space.m }}>
                  <Button small label="Cook tonight" onPress={() => planIt(r)} />
                  {r.missing.length ? <Button small kind="quiet" icon="basket-outline" label="Add missing to Friday list" onPress={() => addMissing(r)} /> : null}
                </View>
                <ShareBar text={`*${r.name}* (${r.minutes} min)\n${r.steps.map((s, i) => `${i + 1}. ${s}`).join("\n")}`} subject={r.name} />
              </Sheet>
            ))}
        </Section>
      )}
    </Screen>
  );
}
