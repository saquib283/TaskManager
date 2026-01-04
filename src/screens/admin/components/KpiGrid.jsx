import React from 'react';
import { View } from 'react-native';
import { Card, Text } from 'react-native-paper';

const KpiGrid = ({ values = [], labels = [], theme, scale, screenWidth, styles }) => {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginBottom: 16 }}>
      {values.map((value, idx) => (
        <Card key={idx} style={[styles.kpiCard, { width: screenWidth < 400 ? '48%' : '30%', backgroundColor: theme.colors.card }]}>
          <Card.Content style={{ alignItems: 'center' }}>
            <Text style={[styles.kpiValue, { fontSize: 18 * scale, color: theme.colors.text }]}>{value}</Text>
            <Text style={[styles.kpiLabel, { fontSize: 12 * scale, color: theme.colors.text }]}>
              {labels[idx]}
            </Text>
          </Card.Content>
        </Card>
      ))}
    </View>
  );
};

export default KpiGrid;

