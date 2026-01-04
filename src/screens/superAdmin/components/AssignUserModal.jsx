import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, FlatList, ActivityIndicator, Pressable } from 'react-native';
import firestore from '@react-native-firebase/firestore';
import { Portal, Modal as PaperModal, Searchbar, Text, Button, Divider } from 'react-native-paper';
import Ionicons from 'react-native-vector-icons/Ionicons';

const USERS_COLLECTION = 'users';

const AssignUserModal = ({
  isModalVisible,
  setIsModalVisible,
  targetAdmin,
  assignUsersToAdmin,
  theme,
  styles,
}) => {
  const [loading, setLoading] = useState(false);
  const [users, setUsers] = useState([]);
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [searchTerm, setSearchTerm] = useState('');
  const [errorMessage, setErrorMessage] = useState(null);

  const targetAdminId = targetAdmin?.uid || targetAdmin?.id || null;
  const modalStyles = useMemo(() => localStyles(theme), [theme]);

  const resetState = useCallback(() => {
    setUsers([]);
    setSelectedIds(new Set());
    setSearchTerm('');
    setErrorMessage(null);
  }, []);

  const fetchUsers = useCallback(async () => {
    if (!targetAdminId) return;
    setLoading(true);
    setErrorMessage(null);
    try {
      const snapshot = await firestore().collection(USERS_COLLECTION).get();
      const normalizedUsers = snapshot.docs
        .map(doc => ({ id: doc.id, ...doc.data() }))
        .filter(user => {
          const normalizedRole = String(user.role || '').trim().toLowerCase();
          return normalizedRole === '' || normalizedRole === 'user';
        })
        .filter(user => user.id !== targetAdminId);

      setUsers(normalizedUsers);
      if (normalizedUsers.length === 0) {
        setErrorMessage('No users are available. Create new users or free up existing ones.');
      }
    } catch (error) {
      console.error('[AssignUserModal] fetch error', error);
      setErrorMessage('Unable to load users. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [targetAdminId]);

  useEffect(() => {
    if (isModalVisible) {
      fetchUsers();
    } else {
      resetState();
    }
  }, [isModalVisible, fetchUsers, resetState]);

  const filteredUsers = useMemo(() => {
    if (!searchTerm) return users;
    const lower = searchTerm.toLowerCase();
    return users.filter(user =>
      (user.name && user.name.toLowerCase().includes(lower)) ||
      (user.email && user.email.toLowerCase().includes(lower)) ||
      (user.phone && user.phone.includes(lower)),
    );
  }, [users, searchTerm]);

  const toggleSelection = (id) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleAssign = async () => {
    if (!selectedIds.size || !targetAdminId) return;
    const ids = Array.from(selectedIds);
    const success = await assignUsersToAdmin(ids, targetAdminId);
    if (success) {
      setIsModalVisible(false);
    }
  };

  const renderItem = ({ item }) => {
    const isSelected = selectedIds.has(item.id);
    return (
      <Pressable
        onPress={() => toggleSelection(item.id)}
        style={[
          modalStyles.userItem,
          {
            borderColor: isSelected ? theme.colors.primary : theme.colors.border,
            backgroundColor: isSelected ? theme.colors.primary + '22' : theme.colors.card,
          },
        ]}
      >
        <View style={modalStyles.userItemLeft}>
          <Ionicons
            name={isSelected ? 'checkbox' : 'square-outline'}
            size={22}
            color={isSelected ? theme.colors.primary : theme.colors.text}
            style={{ marginRight: 12 }}
          />
          <View>
            <Text style={[modalStyles.userName, { color: theme.colors.text }]}>
              {item.name || item.email || 'Unnamed User'}
            </Text>
            <Text style={[modalStyles.userMeta, { color: theme.colors.text + 'AA' }]}>
              {item.email || item.phone || 'No contact info'}
            </Text>
          </View>
        </View>
        {item.adminId ? (
          <Text style={[modalStyles.assignedBadge, { color: theme.colors.warning }]}>
            Assigned
          </Text>
        ) : null}
      </Pressable>
    );
  };

  const containerStyle = {
    backgroundColor: theme.colors.card,
    margin: 20,
    borderRadius: 20,
    padding: 20,
  };

  const selectedCount = selectedIds.size;

  return (
    <Portal>
      <PaperModal
        visible={isModalVisible}
        onDismiss={() => setIsModalVisible(false)}
        contentContainerStyle={containerStyle}
      >
        <Text style={[styles.modalHeader, { color: theme.colors.text }]}>
          Assign Users to {targetAdmin?.name || 'Admin'}
        </Text>

        <Searchbar
          placeholder="Search users"
          value={searchTerm}
          onChangeText={setSearchTerm}
          style={[styles.searchBar, { backgroundColor: theme.colors.background }]}
          inputStyle={{ color: theme.colors.text }}
          iconColor={theme.colors.text}
        />

        <View style={modalStyles.listContainer}>
          {loading ? (
            <ActivityIndicator size="large" color={theme.colors.primary} style={{ marginTop: 24 }} />
          ) : errorMessage ? (
            <Text style={{ color: theme.colors.text + 'AA', textAlign: 'center', marginTop: 16 }}>
              {errorMessage}
            </Text>
          ) : filteredUsers.length === 0 ? (
            <Text style={{ color: theme.colors.text + 'AA', textAlign: 'center', marginTop: 16 }}>
              No users match your search.
            </Text>
          ) : (
            <FlatList
              data={filteredUsers}
              keyExtractor={(item) => item.id}
              renderItem={renderItem}
              ItemSeparatorComponent={() => <Divider style={{ opacity: 0.1 }} />}
              showsVerticalScrollIndicator={false}
              style={{ maxHeight: 320 }}
            />
          )}
        </View>

        <View style={styles.modalActions}>
          <Button
            mode="outlined"
            onPress={() => setIsModalVisible(false)}
            style={[styles.actionButtonSpace, { borderColor: theme.colors.border, borderRadius: 8 }]}
            textColor={theme.colors.text}
          >
            Cancel
          </Button>
          <Button
            mode="contained"
            onPress={handleAssign}
            disabled={!selectedCount}
            style={[styles.actionButtonSpace, { borderRadius: 8 }]}
            buttonColor={theme.colors.primary}
            textColor="#fff"
          >
            Assign {selectedCount ? `(${selectedCount})` : ''}
          </Button>
        </View>
      </PaperModal>
    </Portal>
  );
};

export default AssignUserModal;

const localStyles = (theme) => ({
  userItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderRadius: 12,
    marginBottom: 8,
  },
  userItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  userName: {
    fontWeight: '600',
    fontSize: 15,
  },
  userMeta: {
    fontSize: 12,
    marginTop: 2,
  },
  assignedBadge: {
    fontSize: 12,
    fontWeight: '600',
  },
  listContainer: {
    marginTop: 12,
    marginBottom: 16,
  },
});
