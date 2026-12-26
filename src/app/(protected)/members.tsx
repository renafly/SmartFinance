import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useDialog } from '@/providers/ModalProvider';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/theme/ThemeProvider';
import { textStyles, typography } from '@/theme/typography';
import { radius } from '@/theme/radius';
import { Badge } from '@/components/data-surface';
import { spacing } from '@/theme/spacing';

import { Page, Card, Section, Field, Button, Pill } from '@/components/migrated-page';
import { useAuth } from '../../providers/AuthProvider';
import {
  useCreateHouseholdInvitation,
  useDeclineHouseholdInvitation,
  useHouseholdInvitations,
  useHouseholdMemberDetails,
  useHouseholdMembers,
  useLeaveHousehold,
  useMyHouseholdInvitations,
  useRemoveHouseholdMember,
  useRevokeHouseholdInvitation,
  useTransferHouseholdOwnership,
  useAcceptHouseholdInvitation,
} from '../../features/households/hooks';

const roles = ['owner', 'admin', 'member'] as const;

export default function MembersScreen() {
  const { colors } = useTheme();
  const { t } = useTranslation('common');
  const dialog = useDialog();
  const { householdId, profile, isDemo } = useAuth();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<(typeof roles)[number]>('member');
  const membersQuery = useHouseholdMemberDetails();
  const compactMembersQuery = useHouseholdMembers();
  const invitationsQuery = useHouseholdInvitations();
  const myInvitationsQuery = useMyHouseholdInvitations();
  const createInvitation = useCreateHouseholdInvitation();
  const revokeInvitation = useRevokeHouseholdInvitation();
  const acceptInvitation = useAcceptHouseholdInvitation();
  const declineInvitation = useDeclineHouseholdInvitation();
  const transferOwnership = useTransferHouseholdOwnership();
  const removeMember = useRemoveHouseholdMember();
  const leaveHousehold = useLeaveHousehold();

  const currentUserId = profile?.id ?? null;
  const isCurrentUserOwner = useMemo(
    () => (membersQuery.data ?? []).some((member) => member.userId === currentUserId && member.role === 'owner'),
    [membersQuery.data, currentUserId],
  );
  const canInviteMember = !createInvitation.isPending && email.trim().length > 0;

  async function handleCreateInvitation() {
    if (!householdId || !email.trim()) return;

    await createInvitation.mutateAsync({
      householdId,
      email: email.trim(),
      role,
    });

    setEmail('');
  }

  function handleRemoveMember(member: { userId: string; fullName: string | null; email: string | null; role: string }) {
    if (!householdId) return;

    const displayName = member.fullName ?? member.email ?? t('members.thisMember');

    void dialog
      .confirm({
        title: t('members.removeTitle'),
        message: t('members.removeMessage', { name: displayName }),
        confirmLabel: t('remove'),
        destructive: true,
      })
      .then((ok) => {
        if (ok) void removeMember.mutateAsync({ householdId, userIdToRemove: member.userId });
      });
  }

  // Ownership used to go to "the first non-owner" with no confirmation;
  // now the owner picks the member explicitly and confirms.
  function handleTransferOwnership(member: { userId: string; fullName: string | null; email: string | null }) {
    if (!householdId) return;
    const displayName = member.fullName ?? member.email ?? t('members.thisMember');
    void dialog
      .confirm({
        title: t('members.transferTitle'),
        message: t('members.transferMessage', { name: displayName }),
        confirmLabel: t('members.makeOwner'),
        destructive: true,
      })
      .then((ok) => {
        if (ok) void transferOwnership.mutateAsync({ householdId, newOwnerId: member.userId });
      });
  }

  function handleLeaveHousehold() {
    if (!householdId) return;
    void dialog
      .confirm({
        title: t('members.leaveTitle'),
        message: t('members.leaveMessage', { name: t('members.thisHousehold') }),
        confirmLabel: t('members.leaveHousehold'),
        destructive: true,
      })
      .then((ok) => {
        if (ok) void leaveHousehold.mutateAsync(householdId);
      });
  }

  return (
    <Page title={t('members.title')} subtitle={t('members.subtitle')}>
      {/* The shared demo cannot invite anyone. */}
      {isDemo ? null : (<Card>
        <Section title={t('members.inviteTitle')}>
          <Field label={t('members.email')} value={email} onChangeText={setEmail} placeholder="name@example.com" keyboardType="email-address" />
          <View style={{ flexDirection: 'row', gap: spacing(2), flexWrap: 'wrap' }}>
            {roles.map((item) => (
              <Pill key={item} label={t(`settings.role.${item}`)} active={role === item} onPress={() => setRole(item)} />
            ))}
          </View>
          <Button label={createInvitation.isPending ? t('sending') : t('members.sendInvite')} onPress={() => void handleCreateInvitation()} disabled={!canInviteMember} />
        </Section>
      </Card>)}

      <Section title={t('members.currentTitle')} subtitle={t('members.currentSubtitle', { count: compactMembersQuery.data?.length ?? 0 })}>
        <Card>
          <View>
            {(membersQuery.data ?? []).map((member, index) => {
              const displayName = member.fullName ?? member.email ?? member.userId;
              const isSelf = member.userId === currentUserId;
              const canManage = member.role !== 'owner' && !isSelf;
              return (
                <View
                  key={member.userId}
                  style={[
                    styles.memberRow,
                    index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
                  ]}
                >
                  <View style={[styles.avatar, { backgroundColor: colors.primarySoft }]}>
                    <Text style={[styles.avatarText, { color: colors.primary }]}>{getInitials(displayName)}</Text>
                  </View>
                  <View style={styles.memberCopy}>
                    <Text numberOfLines={1} style={[styles.memberName, { color: colors.text }]}>
                      {displayName}
                      {isSelf ? <Text style={{ color: colors.textSecondary }}>{` · ${t('members.you')}`}</Text> : null}
                    </Text>
                    <Text numberOfLines={1} style={[styles.memberMeta, { color: colors.textSecondary }]}>
                      {member.email ?? t('members.noEmail')}
                    </Text>
                  </View>
                  <Badge
                    label={`${t(`settings.role.${member.role}`)}${member.status === 'pending' ? ` · ${t('members.status.pending')}` : ''}`}
                    tone={member.role === 'owner' ? 'primary' : 'neutral'}
                  />
                  {canManage ? (
                    <View style={styles.memberActions}>
                      {isCurrentUserOwner ? (
                        <Button
                          label={t('members.makeOwner')}
                          variant="secondary"
                          disabled={transferOwnership.isPending}
                          onPress={() => handleTransferOwnership(member)}
                        />
                      ) : null}
                      <Button
                        label={removeMember.isPending ? t('removing') : t('remove')}
                        variant="danger"
                        onPress={() => handleRemoveMember(member)}
                        disabled={removeMember.isPending}
                      />
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        </Card>
      </Section>
      {isDemo ? null : (<Section title={t('members.pendingTitle')} subtitle={t('members.pendingSubtitle')}>
        <View style={{ gap: spacing(2.5) }}>
          {(invitationsQuery.data ?? []).map((invite: any) => (
            <Card key={invite.id}>
              <Text style={{ color: colors.text, fontWeight: typography.fontWeight.bold }}>{invite.email}</Text>
              <Text style={{ color: colors.textSecondary }}>{t(`settings.role.${invite.role}`)} · {t('members.expires', { date: invite.expires_at ? new Date(invite.expires_at).toLocaleDateString() : t('members.noDate') })}</Text>
              <Button label={t('members.revoke')} variant="danger" onPress={() => void revokeInvitation.mutateAsync(invite.id)} />
            </Card>
          ))}
        </View>
      </Section>)}

      <Section title={t('members.myTitle')} subtitle={t('members.mySubtitle')}>
        <View style={{ gap: spacing(2.5) }}>
          {(myInvitationsQuery.data ?? []).map((invite: any) => (
            <Card key={invite.id}>
              <Text style={{ color: colors.text, fontWeight: typography.fontWeight.bold }}>{invite.household_name}</Text>
              <Text style={{ color: colors.textSecondary }}>{invite.email} · {t(`settings.role.${invite.role}`)}</Text>
              <View style={{ flexDirection: 'row', gap: spacing(2), flexWrap: 'wrap' }}>
                <Button label={t('accept')} onPress={() => void acceptInvitation.mutateAsync(invite.token)} />
                <Button label={t('decline')} variant="secondary" onPress={() => void declineInvitation.mutateAsync(invite.token)} />
              </View>
            </Card>
          ))}
        </View>
      </Section>
      <Card>
        <Section title={t('members.dangerZone')} subtitle={t('members.dangerZoneSubtitle')}>
          <View style={{ alignItems: 'flex-start' }}>
            <Button
              label={t('members.leaveHousehold')}
              variant="danger"
              disabled={!householdId || leaveHousehold.isPending}
              onPress={handleLeaveHousehold}
            />
          </View>
        </Section>
      </Card>
    </Page>
  );
}

function getInitials(name: string) {
  return (
    name
      .split(/[\s@.]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('') || '?'
  );
}

const styles = StyleSheet.create({
  memberRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing(3),
    paddingVertical: spacing(3),
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    ...textStyles.caption,
    fontFamily: typography.fontFamily.semibold,
  },
  memberCopy: {
    flex: 1,
    minWidth: 160,
  },
  memberName: {
    ...textStyles.subheading,
  },
  memberMeta: {
    ...textStyles.caption,
  },
  memberActions: {
    flexDirection: 'row',
    gap: spacing(2),
  },
});
