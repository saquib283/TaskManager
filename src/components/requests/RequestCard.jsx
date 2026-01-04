import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';

const STATUS_COLORS = {
  new: '#0ea5e9',
  pending: '#f59e0b',
  fulfilled: '#16a34a',
  reject: '#dc2626',
  rejected: '#dc2626',
};

const parseDate = (value) => {
  if (!value) return null;
  if (typeof value.toDate === 'function') {
    return value.toDate();
  }
  return value instanceof Date ? value : new Date(value);
};

const formatDisplayDate = (value) => {
  const date = parseDate(value);
  if (!date || Number.isNaN(date.getTime())) return 'N/A';
  return date.toLocaleString();
};

const RequestCard = ({
  request,
  theme,
  scale = 1,
  expanded = false,
  onToggle,
  footerSlot,
  showRecipient = true,
  showRequesterDetails = false,
  showTimeline = false,
}) => {
  if (!request) return null;
  const statusColor = STATUS_COLORS[request.status?.toLowerCase()] || theme.colors.primary;
  const lastRemark = Array.isArray(request.remarks) && request.remarks.length > 0
    ? request.remarks[request.remarks.length - 1]
    : null;

  return (
    <Pressable
      onPress={onToggle}
      style={[styles.card, { backgroundColor: theme.colors.card }]}
    >
      <View style={styles.headerRow}>
        <Text style={[styles.typeText, { color: theme.colors.primary }]} numberOfLines={1}>
          {request.requestType}
        </Text>
        <View style={[styles.statusChip, { borderColor: statusColor, backgroundColor: statusColor + '22' }]}>
          <Ionicons name="ellipse" size={10 * scale} color={statusColor} style={styles.statusIcon} />
          <Text style={[styles.statusText, { color: statusColor }]}>
            {(request.status || 'new').toUpperCase()}
          </Text>
        </View>
      </View>

      <Text style={[styles.description, { color: theme.colors.text }]}>{request.description}</Text>
      {showRequesterDetails && (
        <Text style={[styles.meta, { color: theme.colors.text + '99' }]}>
          Requester: {request.requesterName || 'Unknown'}{request.requesterContact ? ` • ${request.requesterContact}` : ''}
        </Text>
      )}
      <Text style={[styles.meta, { color: theme.colors.text + '99' }]}>
        Submitted: {formatDisplayDate(request.createdAt)}
      </Text>
      {showRecipient && (
        <Text style={[styles.meta, { color: theme.colors.text + '99' }]}>
          Recipient: {request.recipientRole === 'superadmin' ? 'Super Admin' : 'Admin'}
        </Text>
      )}

      {lastRemark && (
        <View style={styles.remarkRow}>
          <Ionicons name="chatbubble-ellipses-outline" size={14 * scale} color={theme.colors.primary} />
          <Text style={[styles.remarkText, { color: theme.colors.text }]} numberOfLines={expanded ? 0 : 2}>
            {lastRemark.text}
          </Text>
        </View>
      )}

      {expanded && showTimeline && Array.isArray(request.remarks) && request.remarks.length > 0 && (
        <View style={styles.remarkList}>
          {request.remarks.map((remark) => (
            <View key={remark.id || remark.createdAt?.seconds || Math.random()} style={styles.remarkItem}>
              <Text style={[styles.remarkMeta, { color: theme.colors.text + '99' }]}>
                {remark.authorRole || remark.createdByRole || 'user'} • {formatDisplayDate(remark.createdAt)}
              </Text>
              <Text style={[styles.remarkBody, { color: theme.colors.text }]}>{remark.text}</Text>
            </View>
          ))}
        </View>
      )}

      {footerSlot ? (
        <View style={styles.footerSlot}>
          {footerSlot}
        </View>
      ) : null}
    </Pressable>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  statusIcon: {
    marginRight: 4,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  typeText: {
    fontWeight: '700',
    fontSize: 16,
    flex: 1,
    marginRight: 10,
  },
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 4,
    gap: 4,
  },
  statusText: {
    fontWeight: '700',
    fontSize: 12,
  },
  description: {
    fontSize: 14,
    marginBottom: 6,
    lineHeight: 20,
  },
  meta: {
    fontSize: 12,
    marginBottom: 2,
  },
  remarkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    gap: 8,
  },
  remarkText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
  },
  remarkList: {
    marginTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E5E7EB',
    paddingTop: 8,
    gap: 10,
  },
  remarkItem: {
    gap: 4,
  },
  remarkMeta: {
    fontSize: 11,
  },
  remarkBody: {
    fontSize: 13,
    lineHeight: 18,
  },
  footerSlot: {
    marginTop: 12,
  },
});

export default RequestCard;
