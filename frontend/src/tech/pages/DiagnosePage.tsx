import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, Bot, ChevronRight, ClipboardList, PlusCircle, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/form";
import { Card, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { boilerModelLabel } from "@/lib/labels";
import type { BoilerModelBrief, UserBoiler } from "@/types";
import { BoilerModelField, SectionTitle, TechPage, errorText } from "@/tech/shared";

const CHECKS = [
  "Boiler does not ignite",
  "Error code on the display",
  "Flue gas temperature too high",
  "Pellet feed / auger blocked",
  "Low output or boiler not reaching temperature",
  "Unusual noise or vibration",
];

export function TechDiagnosePage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [model, setModel] = useState<BoilerModelBrief | null>(null);
  const [boiler, setBoiler] = useState<UserBoiler | undefined>();
  const [symptom, setSymptom] = useState("");

  const prefill = params.get("modelId");
  const prefillModel = useQuery({
    queryKey: ["boiler-model", prefill],
    queryFn: () => api.getBoilerModel(prefill!),
    enabled: Boolean(prefill),
  });
  useEffect(() => {
    const m = prefillModel.data;
    if (m) setModel({ id: m.id, name: m.name, model_number: m.model_number });
  }, [prefillModel.data]);

  const askAi = useMutation({
    mutationFn: () => {
      const firstLine = symptom.trim().split("\n")[0].slice(0, 80);
      const title =
        firstLine || (model ? `Diagnosis · ${boilerModelLabel(model)}` : "New diagnosis");
      return api.createConversation({ title, boiler_model_id: model?.id });
    },
    onSuccess: (conversation) => {
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
      navigate(`/assistant/${conversation.id}`, { state: { draft: symptom.trim() } });
    },
    onError: (e) => toast.error("Could not start the AI assistant", errorText(e)),
  });

  const addIssue = () => {
    const next = new URLSearchParams();
    if (model) next.set("modelId", model.id);
    if (boiler?.serial_number) next.set("serial", boiler.serial_number);
    if (boiler?.site_name) next.set("site", boiler.site_name);
    if (symptom.trim()) next.set("description", symptom.trim());
    navigate(`/issues/new${next.size ? `?${next}` : ""}`);
  };

  return (
    <TechPage
      title="Start"
      accent="Diagnose"
      description="Pick the boiler, describe what it is doing, then get help finding the fault."
    >
      <Card className="space-y-5 p-5">
        <div className="space-y-1">
          <BoilerModelField
            value={model}
            onChange={({ model: m, boiler: b }) => {
              setModel(m);
              setBoiler(b);
            }}
          />
          {boiler && (boiler.serial_number || boiler.site_name) && (
            <p className="text-xs text-muted-foreground">
              {[boiler.serial_number && `S/N ${boiler.serial_number}`, boiler.site_name]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <p className="text-sm font-medium">What's happening?</p>
          <Textarea
            value={symptom}
            onChange={(e) => setSymptom(e.target.value)}
            maxLength={4000}
            rows={4}
            placeholder="Symptoms, error code on the display, when it started, what you already checked"
          />
          <p className="text-xs text-muted-foreground">Optional, but it gives the AI assistant a head start.</p>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium">Common fault checks</p>
          <div className="flex flex-wrap gap-2">
            {CHECKS.map((check) => (
              <button
                key={check}
                type="button"
                onClick={() => setSymptom((s) => (s.trim() ? `${s.trimEnd()}\n${check}` : check))}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-sm hover:border-primary/50 hover:bg-primary/5"
              >
                <PlusCircle className="size-3.5 text-primary" />
                {check}
              </button>
            ))}
          </div>
        </div>
      </Card>

      <SectionTitle title="How do you want to proceed?" />
      <div className="grid gap-3 md:grid-cols-2">
        <OptionCard
          eyebrow="Option 1"
          title="Ask AI Assistant"
          description="Step-by-step checks grounded in the HERZ manuals."
          icon={Bot}
          busy={askAi.isPending}
          onClick={() => askAi.mutate()}
        />
        <OptionCard
          eyebrow="Option 2"
          title="Browse Documentation"
          description={
            model
              ? "Service manuals, wiring diagrams and troubleshooting guides for this model."
              : "Search the whole documentation library by category or keyword."
          }
          icon={BookOpen}
          onClick={() => navigate(`/documents${model ? `?boilerModelId=${model.id}` : ""}`)}
        />
      </div>

      <Card className="flex flex-wrap items-center gap-4 p-5">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-destructive/10 text-destructive">
          <ClipboardList className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">Already know it's a fault?</p>
          <p className="text-sm text-muted-foreground">
            Log it as a service case for the HERZ technical team. You can still diagnose afterwards.
          </p>
        </div>
        <Button variant="secondary" onClick={addIssue}>
          Add Issue / Create Case
        </Button>
      </Card>
    </TechPage>
  );
}

function OptionCard({
  eyebrow,
  title,
  description,
  icon: Icon,
  onClick,
  busy,
}: {
  eyebrow: string;
  title: string;
  description: string;
  icon: LucideIcon;
  onClick: () => void;
  busy?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className="flex items-center gap-4 rounded-xl border border-border bg-card p-5 text-left transition-colors hover:border-primary/50 hover:bg-primary/5 disabled:opacity-60"
    >
      <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Icon className="size-6" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-semibold tracking-wide text-primary uppercase">{eyebrow}</span>
        <span className="block font-semibold">{title}</span>
        <span className="block text-sm text-muted-foreground">{description}</span>
      </span>
      {busy ? <Spinner className="size-5" /> : <ChevronRight className="size-5 text-muted-foreground" />}
    </button>
  );
}
