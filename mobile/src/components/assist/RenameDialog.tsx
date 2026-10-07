import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button, Field } from '@/components/ui';
import { useT } from '@/i18n';
import { conversationsStrings } from '@/i18n/strings/assist';
import { common } from '@/i18n/strings/common';
import { api, errorMessage } from '@/lib/api';
import { colors, radius, space, type } from '@/theme';
import type { ConversationDetail } from '@/types';

/** Centered dialog to rename a conversation; updates cached lists and detail. */
export function RenameDialog({
  conversation,
  onClose,
}: {
  conversation: { id: string; title: string } | null;
  onClose: () => void;
}) {
  const t = useT(conversationsStrings);
  const tc = useT(common);
  const queryClient = useQueryClient();
  const [title, setTitle] = useState('');

  useEffect(() => {
    if (conversation) setTitle(conversation.title);
  }, [conversation]);

  const rename = useMutation({
    mutationFn: () => api.renameConversation(conversation!.id, title.trim()),
    onSuccess: (updated) => {
      queryClient.setQueryData<ConversationDetail>(['conversation', updated.id], (old) =>
        old ? { ...old, title: updated.title } : old,
      );
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
      onClose();
    },
    onError: (e) => Alert.alert(t('renameError'), errorMessage(e)),
  });

  const unchanged = !title.trim() || title.trim() === conversation?.title;

  return (
    <Modal visible={Boolean(conversation)} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={tc('close')} />
        <View style={styles.dialog}>
          <Text style={type.h2}>{t('renameTitle')}</Text>
          <Field label={t('name')} value={title} onChangeText={setTitle} maxLength={200} autoFocus onSubmitEditing={() => !unchanged && rename.mutate()} />
          <View style={styles.row}>
            <Button title={tc('cancel')} variant="outline" style={{ flex: 1 }} onPress={onClose} />
            <Button title={tc('save')} style={{ flex: 1 }} loading={rename.isPending} disabled={unchanged} onPress={() => rename.mutate()} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'center', padding: space.xl },
  dialog: { backgroundColor: colors.white, borderRadius: radius.xl, padding: space.xl, gap: space.lg },
  row: { flexDirection: 'row', gap: space.md },
});
