import React from 'react';
import { View } from 'react-native';
import { Card, Button, Text } from 'react-native-paper';
import Ionicons from 'react-native-vector-icons/Ionicons';

const UserCard = ({ item, theme, RNPTheme, userTasks = [], onOpenTasks, onOpenAssign }) => {
  const pendingTasks = userTasks.filter(t => t.status === 'pending' || t.status === 'inprogress');

  let nearestDeadline = null;
  if (pendingTasks.length > 0) {
    nearestDeadline = pendingTasks
      .map(t => t.deadline?.toDate?.())
      .filter(Boolean)
      .sort((a, b) => a - b)[0];
  }

  let deadlineColor = theme.colors.text;
  let deadlineLabel = 'No pending deadline';
  if (nearestDeadline) {
    const now = new Date();
    const diffHours = (nearestDeadline - now) / (1000 * 60 * 60);
    if (diffHours < 0) {
      deadlineColor = theme.colors.primary;
      deadlineLabel = 'Deadline Passed';
    } else if (diffHours <= 72) {
      deadlineColor = theme.colors.border;
      deadlineLabel = 'Due Soon';
    } else {
      deadlineColor = RNPTheme.colors.onSurfaceVariant;
      deadlineLabel = 'Upcoming';
    }
  }

  const badgeBgColor = pendingTasks.length > 0 ? theme.colors.notification : RNPTheme.colors.surfaceVariant;
  const buttonTextColor = theme.dark ? '#FFFFFF' : theme.colors.text;
  const textColor = theme.colors.text;

  return (
    <Card style={{ marginBottom: 16, borderRadius: 12, elevation: 4, backgroundColor: theme.colors.card }}>
      <Card.Content>
        <Text variant="titleLarge" style={{ color: textColor, fontWeight: '700' }}>{item.name}</Text>
        <Text style={{ color: RNPTheme.colors.onSurfaceVariant, marginBottom: 8, fontSize: 13 }}>{item.email || item.phone}</Text>

        {pendingTasks.length > 0 && (
          <View style={{ position: 'absolute', top: 16, right: 16, borderRadius: 12, width: 28, height: 28, justifyContent: 'center', alignItems: 'center', zIndex: 1, backgroundColor: badgeBgColor }}>
            <Text style={{ color: '#fff', fontSize: 14, fontWeight: '700' }}>{pendingTasks.length}</Text>
          </View>
        )}

        {nearestDeadline && (
          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8 }}>
            <Ionicons name="calendar-outline" size={16} color={deadlineColor} style={{ marginRight: 6 }} />
            <Text style={{ color: deadlineColor, fontWeight: '600', fontSize: 13 }}>
              {`${nearestDeadline.toDateString()} - ${deadlineLabel}`}
            </Text>
          </View>
        )}

        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 16 }}>
          <Button
            mode="outlined"
            onPress={onOpenTasks}
            textColor={buttonTextColor}
            style={{ flex: 0.48, borderRadius: 8, paddingVertical: 4, borderColor: theme.colors.primary }}
            icon={() => <Ionicons name="list-outline" size={18} color={theme.colors.primary} />}
          >
            {`${userTasks.length} Tasks`}
          </Button>
          <Button
            mode="contained"
            onPress={onOpenAssign}
            buttonColor={theme.colors.border}
            textColor={buttonTextColor}
            style={{ flex: 0.48, borderRadius: 8, paddingVertical: 4 }}
            icon={() => <Ionicons name="add-circle-outline" size={18} color={buttonTextColor} />}
          >
            Assign
          </Button>
        </View>
      </Card.Content>
    </Card>
  );
};

export default UserCard;

