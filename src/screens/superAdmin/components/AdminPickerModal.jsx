import React from 'react';
import { View, Text, FlatList, Pressable } from 'react-native';
import { Portal, Modal } from 'react-native-paper';
import Ionicons from 'react-native-vector-icons/Ionicons';

const AdminPickerModal = ({
  isVisible,
  onDismiss,
  admins,
  currentUser,
  theme,
  setUsers,
  setIsLoading,
  currentAdminId,
  styles,
}) => {
  const handleAdminSelection = async (newAdmin) => {
    if (newAdmin.uid === currentAdminId) {
      onDismiss();
      return;
    }
    try {
      setIsLoading(true);
      // Update user's adminId
      const firestore = (await import('@react-native-firebase/firestore')).default;
      await firestore().collection('users').doc(currentUser.uid).update({ adminId: newAdmin.uid });
      setUsers(prevUsers => prevUsers.map(u => (u.uid === currentUser.uid ? { ...u, adminId: newAdmin.uid } : u)));
      onDismiss();
    } catch (error) {
      console.error('Error changing admin:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const renderAdminItem = ({ item }) => (
    <Pressable
      onPress={() => handleAdminSelection(item)}
      style={({ pressed }) => [
        styles.adminListItem,
        {
          backgroundColor: item.uid === currentAdminId ? theme.colors.primary + '22' : theme.colors.background,
          opacity: pressed ? 0.7 : 1,
          borderColor: theme.colors.border,
        },
      ]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Ionicons
          name={item.uid === currentAdminId ? 'checkmark-circle-outline' : 'person-circle-outline'}
          size={24}
          color={theme.colors.text}
          style={{ marginRight: 10 }}
        />
        <View>
          <Text style={[styles.adminName, { color: theme.colors.text }]}>
            {item.name || item.email || item.phone || 'Admin Name'}
          </Text>
          <Text style={[styles.adminRole, { color: theme.colors.text }]}>({item.role})</Text>
        </View>
      </View>
    </Pressable>
  );

  return (
    <Portal>
      <Modal visible={isVisible} onDismiss={onDismiss} contentContainerStyle={[styles.paperModalContainer, { backgroundColor: theme.colors.card, maxHeight: '80%' }] }>
        <Text style={[styles.modalTitle, { color: theme.colors.text }]}>
          {currentAdminId ? `Select New Admin for ${currentUser?.name}` : `Assign Admin to ${currentUser?.name}`}
        </Text>
        {admins.length === 0 ? (
          <Text style={[styles.adminEmptyText, { color: theme.colors.text }]}>No administrators found.</Text>
        ) : (
          <FlatList
            data={admins}
            renderItem={renderAdminItem}
            keyExtractor={item => item.uid}
            style={{ flexGrow: 0 }}
            contentContainerStyle={{ paddingBottom: 24 }}
            ItemSeparatorComponent={() => (
              <View style={{ height: 1, backgroundColor: theme.colors.border + '55', marginVertical: 4 }} />
            )}
          />
        )}
        <Pressable onPress={onDismiss} style={[styles.modalButton, { marginTop: 20 }] }>
          <Text style={styles.modalButtonText}>Cancel</Text>
        </Pressable>
      </Modal>
    </Portal>
  );
};

export default AdminPickerModal;
