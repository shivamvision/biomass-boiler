import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, MessagesSquare, PlusCircle } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/form";
import { Card } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { BoilerModelBrief, IssuePriority } from "@/types";
import { BoilerModelField, FaultTypeChips, RemoveButton, TechPage, errorText } from "@/tech/shared";

const PRIORITIES: { value: IssuePriority; label: string; dot: string }[] = [
  { value: "low", label: "Low", dot: "bg-slate-400" },
  { value: "medium", label: "Medium", dot: "bg-sky-500" },
  { value: "high", label: "High", dot: "bg-amber-500" },
  { value: "critical", label: "Critical", dot: "bg-red-500" },
];

export function TechAddIssuePage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [model, setModel] = useState<BoilerModelBrief | null>(null);
  const [title, setTitle] = useState(params.get("title") ?? "");
  const [description, setDescription] = useState(params.get("description") ?? "");
  const [faultTypeId, setFaultTypeId] = useState<string | null>(null);
  const [priority, setPriority] = useState<IssuePriority>("medium");
  const [serial, setSerial] = useState(params.get("serial") ?? "");
  const [site, setSite] = useState(params.get("site") ?? "");
  const [conversationIds, setConversationIds] = useState<string[]>(
    params.getAll("conversationId").filter(Boolean),
  );
  const [documentIds, setDocumentIds] = useState<string[]>(params.getAll("documentId").filter(Boolean));
  const [submitted, setSubmitted] = useState(false);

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

  const conversations = useQueries({
    queries: conversationIds.map((id) => ({
      queryKey: ["conversation", id],
      queryFn: () => api.getConversation(id),
    })),
  });
  const documents = useQueries({
    queries: documentIds.map((id) => ({ queryKey: ["document", id], queryFn: () => api.getDocument(id) })),
  });

  const titleError = submitted && !title.trim() ? "Give the fault a short name" : undefined;
  const descriptionError = submitted && !description.trim() ? "Describe what is happening" : undefined;

  const create = useMutation({
    mutationFn: () =>
      api.createIssue({
        title: title.trim(),
        description: description.trim(),
        priority,
        boiler_model_id: model?.id ?? null,
        fault_type_id: faultTypeId,
        serial_number: serial.trim() || null,
        site_name: site.trim() || null,
        conversation_ids: conversationIds,
        document_ids: documentIds,
      }),
    onSuccess: (issue) => {
      queryClient.setQueryData(["issue", issue.id], issue);
      queryClient.invalidateQueries({ queryKey: ["issues"] });
      queryClient.invalidateQueries({ queryKey: ["issue-stats"] });
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
      conversationIds.forEach((id) => queryClient.invalidateQueries({ queryKey: ["conversation", id] }));
      toast.success(`Case ${issue.reference} created`);
      navigate(`/issues/${issue.id}`, { replace: true });
    },
    onError: (e) => toast.error("Could not create the case", errorText(e)),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (title.trim() && description.trim()) create.mutate();
  };

  return (
    <TechPage
      title="Add Issue /"
      accent="Create Case"
      description="Report an issue, error or fault to create a service case and get support from HERZ technical team."
    >
      <form onSubmit={submit} className="space-y-5">
        <Card className="space-y-5 p-5">
          <BoilerModelField
            value={model}
            onChange={({ model: m, boiler }) => {
              setModel(m);
              if (boiler) {
                setSerial(boiler.serial_number ?? "");
                setSite(boiler.site_name ?? "");
              }
            }}
          />
          <Field label="Fault summary" error={titleError}>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={200}
              placeholder="e.g. E14 flame failure on start-up"
            />
          </Field>
          <Field label="Description" error={descriptionError}>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={10000}
              rows={5}
              placeholder="Symptoms, error codes, when it started, what you have already checked"
            />
          </Field>
          <FaultTypeChips value={faultTypeId} onChange={setFaultTypeId} />
          <div className="space-y-2">
            <p className="text-sm font-medium">Priority</p>
            <div className="flex flex-wrap gap-2">
              {PRIORITIES.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  onClick={() => setPriority(p.value)}
                  className={cn(
                    "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm",
                    priority === p.value
                      ? "border-primary bg-primary/10 font-medium text-primary"
                      : "border-border bg-card hover:border-primary/50",
                  )}
                >
                  <span className={cn("size-2 rounded-full", p.dot)} />
                  {p.label}
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Serial number">
              <Input
                value={serial}
                onChange={(e) => setSerial(e.target.value.toUpperCase())}
                maxLength={120}
                placeholder="Optional"
              />
            </Field>
            <Field label="Site">
              <Input value={site} onChange={(e) => setSite(e.target.value)} maxLength={200} placeholder="Optional" />
            </Field>
          </div>
        </Card>

        {(conversationIds.length > 0 || documentIds.length > 0) && (
          <Card className="space-y-2 p-5">
            <p className="text-sm font-semibold">Attached from your diagnosis</p>
            {conversationIds.map((id, i) => (
              <div key={id} className="flex items-center gap-3 text-sm">
                <MessagesSquare className="size-4 text-primary" />
                <span className="text-muted-foreground">AI conversation</span>
                <span className="min-w-0 flex-1 truncate font-medium">
                  {conversations[i]?.data?.title ?? "…"}
                </span>
                <RemoveButton
                  label="Remove"
                  onClick={() => setConversationIds((ids) => ids.filter((x) => x !== id))}
                />
              </div>
            ))}
            {documentIds.map((id, i) => (
              <div key={id} className="flex items-center gap-3 text-sm">
                <FileText className="size-4 text-primary" />
                <span className="text-muted-foreground">Document</span>
                <span className="min-w-0 flex-1 truncate font-medium">{documents[i]?.data?.title ?? "…"}</span>
                <RemoveButton label="Remove" onClick={() => setDocumentIds((ids) => ids.filter((x) => x !== id))} />
              </div>
            ))}
          </Card>
        )}

        <Button type="submit" size="lg" className="w-full sm:w-auto" loading={create.isPending}>
          Create Case
          <PlusCircle />
        </Button>
      </form>
    </TechPage>
  );
}
