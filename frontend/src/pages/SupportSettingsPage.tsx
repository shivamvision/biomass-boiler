import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Save } from "lucide-react";
import { useEffect, useState } from "react";

import { PageHeader } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/form";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  LoadingBlock,
} from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { ApiError, api } from "@/lib/api";
import type { SupportInfo } from "@/types";

type Form = Record<keyof SupportInfo, string>;

const EMPTY: Form = {
  company_name: "",
  phone: "",
  whatsapp: "",
  emergency_phone: "",
  email: "",
  website: "",
  address: "",
  hours: "",
  message: "",
};

function toForm(info: SupportInfo): Form {
  return Object.fromEntries(
    Object.keys(EMPTY).map((key) => [key, info[key as keyof SupportInfo] ?? ""]),
  ) as Form;
}

export function SupportSettingsPage() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<Form>(EMPTY);

  const supportQuery = useQuery({ queryKey: ["support"], queryFn: api.getSupport });

  useEffect(() => {
    if (supportQuery.data) setForm(toForm(supportQuery.data));
  }, [supportQuery.data]);

  const set = (key: keyof Form) => (e: { target: { value: string } }) =>
    setForm((current) => ({ ...current, [key]: e.target.value }));

  const save = useMutation({
    mutationFn: () => {
      const blankToNull = (value: string) => value.trim() || null;
      return api.updateSupport({
        company_name: form.company_name.trim() || "HERZ Energia",
        phone: blankToNull(form.phone),
        whatsapp: blankToNull(form.whatsapp),
        emergency_phone: blankToNull(form.emergency_phone),
        email: blankToNull(form.email),
        website: blankToNull(form.website),
        address: blankToNull(form.address),
        hours: blankToNull(form.hours),
        message: blankToNull(form.message),
      });
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(["support"], saved);
      toast.success("Support details saved", "The mobile app shows them on its next refresh.");
    },
    onError: (e) =>
      toast.error("Could not save", e instanceof ApiError ? e.message : undefined),
  });

  const dirty =
    supportQuery.data !== undefined &&
    JSON.stringify(toForm(supportQuery.data)) !== JSON.stringify(form);

  if (supportQuery.isLoading) return <LoadingBlock label="Loading support details…" />;

  if (supportQuery.isError) {
    return (
      <div className="p-6">
        <EmptyState
          icon={<AlertCircle className="size-5" />}
          title="Could not load support details"
          description={
            supportQuery.error instanceof ApiError ? supportQuery.error.message : undefined
          }
          action={
            <Button variant="outline" onClick={() => supportQuery.refetch()}>
              Try again
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Help & Support"
        description="Contact details engineers see on the Help & Support screen of the mobile app. The page is public, so it can also be reached from the sign-in and forgot-password screens."
        actions={
          <Button
            onClick={() => save.mutate()}
            loading={save.isPending}
            disabled={!dirty}
          >
            <Save />
            Save changes
          </Button>
        }
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Contact</CardTitle>
            <CardDescription>
              Phone numbers and email open the dialler or mail app when tapped.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Field label="Company name" htmlFor="support-company">
              <Input
                id="support-company"
                value={form.company_name}
                onChange={set("company_name")}
                placeholder="HERZ Energia"
                maxLength={200}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Phone" htmlFor="support-phone">
                <Input
                  id="support-phone"
                  type="tel"
                  value={form.phone}
                  onChange={set("phone")}
                  maxLength={60}
                />
              </Field>
              <Field label="WhatsApp" htmlFor="support-whatsapp" hint="International format, e.g. +39…">
                <Input
                  id="support-whatsapp"
                  type="tel"
                  value={form.whatsapp}
                  onChange={set("whatsapp")}
                  maxLength={60}
                />
              </Field>
              <Field
                label="Emergency phone"
                htmlFor="support-emergency"
                hint="Out-of-hours line, shown prominently."
              >
                <Input
                  id="support-emergency"
                  type="tel"
                  value={form.emergency_phone}
                  onChange={set("emergency_phone")}
                  maxLength={60}
                />
              </Field>
              <Field label="Email" htmlFor="support-email">
                <Input
                  id="support-email"
                  type="email"
                  value={form.email}
                  onChange={set("email")}
                  placeholder="support@example.com"
                />
              </Field>
            </div>
            <Field label="Website" htmlFor="support-website">
              <Input
                id="support-website"
                type="url"
                value={form.website}
                onChange={set("website")}
                placeholder="https://"
                maxLength={300}
              />
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Details</CardTitle>
            <CardDescription>Plain text; line breaks are kept.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Field label="Opening hours" htmlFor="support-hours">
              <Textarea
                id="support-hours"
                value={form.hours}
                onChange={set("hours")}
                placeholder={"Mon–Fri 08:00–18:00\nSat 09:00–13:00"}
                maxLength={500}
              />
            </Field>
            <Field label="Address" htmlFor="support-address">
              <Textarea
                id="support-address"
                value={form.address}
                onChange={set("address")}
                maxLength={1000}
              />
            </Field>
            <Field
              label="Message"
              htmlFor="support-message"
              hint="An intro shown above the contact options."
            >
              <Textarea
                id="support-message"
                value={form.message}
                onChange={set("message")}
                maxLength={2000}
              />
            </Field>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
