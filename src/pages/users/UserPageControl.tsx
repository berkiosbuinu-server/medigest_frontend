// pages/users/UserPageControl.tsx
import React, { useState, useEffect, useCallback } from 'react';
import {
  Box,
  Card,
  CardContent,
  Typography,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TablePagination,
  TextField,
  InputAdornment,
  IconButton,
  Button,
  Chip,
  Avatar,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  FormHelperText,
  Alert,
  Snackbar,
  CircularProgress,
  Paper,
  Switch,
  FormControlLabel,
  Tooltip,
  Tabs,
  Tab,
  ToggleButton,
  ToggleButtonGroup,
} from '@mui/material';
import {
  Search as SearchIcon,
  Add as AddIcon,
  Edit as EditIcon,
  Delete as DeleteIcon,
  Refresh as RefreshIcon,
  People as PeopleIcon,
  History as HistoryIcon,
  VpnKey as KeyIcon,
  Phone as PhoneIcon,
  Close as CloseIcon,
  Visibility as VisibilityIcon,
  VisibilityOff as VisibilityOffIcon,
  ContentCopy as CopyIcon,
  Store as StoreIcon,
} from '@mui/icons-material';
import api from '@/api/client';
import { format } from '@/utils/date';

// ============================================================
// TYPES
// ============================================================

interface User {
  id: string;
  email: string;
  nom_complet: string;
  telephone?: string;
  role: string;
  actif: boolean;
  created_at: string;
  last_login?: string;
  tenant_id: string;
  branch_id?: string | null;
  active_branch_id?: string | null;
}

interface Branch {
  id: string;
  name: string;
  code?: string;
  city?: string;
  is_main_branch?: boolean;
}

interface UserAction {
  id: string;
  action_type: string;
  module: string;
  action_description: string;
  created_at: string;
  status: string;
}

interface UserSessionItem {
  id: string;
  login_time: string | null;
  logout_time: string | null;
  last_activity: string | null;
  duration_minutes: number | null;
  ip_address?: string | null;
  platform?: string | null;
  device_type?: string | null;
  browser?: string | null;
  os?: string | null;
  is_active: boolean;
  is_online: boolean;
  branch_name?: string | null;
}

interface UserFormData {
  nom_complet: string;
  email: string;
  telephone: string;
  role: string;
  actif: boolean;
  branch_id: string;
  password: string;
  confirm_password: string;
}

type DialogType = 'create' | 'edit' | 'delete' | 'history' | 'password' | null;

const EMPTY_FORM: UserFormData = {
  nom_complet: '',
  email: '',
  telephone: '',
  role: 'vendeur',
  actif: true,
  branch_id: '',
  password: '',
  confirm_password: '',
};

// Rôles acceptés par l'API
const AVAILABLE_ROLES = [
  { value: 'admin', label: 'Administrateur', color: '#f44336' },
  { value: 'gestionnaire', label: 'Gestionnaire', color: '#ff9800' },
  { value: 'pharmacien', label: 'Pharmacien', color: '#2196f3' },
  { value: 'caissier', label: 'Caissier', color: '#4caf50' },
  { value: 'vendeur', label: 'Vendeur', color: '#9c27b0' },
  { value: 'comptable', label: 'Comptable', color: '#00bcd4' },
  { value: 'stockiste', label: 'Stockiste', color: '#795548' },
  { value: 'preparateur', label: 'Préparateur', color: '#607d8b' },
  { value: 'membre', label: 'Membre', color: '#9e9e9e' },
];

const getErrorMessage = (error: any, fallback: string): string => {
  const detail = error?.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail.map((d: any) => d?.msg || JSON.stringify(d)).join(' ; ');
  }
  if (detail && typeof detail === 'object') return detail.message || fallback;
  return error?.response?.data?.message || fallback;
};

const formatDateTime = (value?: string | null, pattern = 'DD/MM/YYYY HH:mm'): string =>
  value ? format(value, pattern) : '—';

const formatDuration = (minutes?: number | null): string => {
  if (minutes === null || minutes === undefined) return '—';
  if (minutes < 1) return '< 1 min';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h} h ${m.toString().padStart(2, '0')} min` : `${m} min`;
};

// ============================================================
// COMPOSANT PRINCIPAL
// ============================================================

const UserPageControl: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState<User[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [totalUsers, setTotalUsers] = useState(0);
  const [filterRole, setFilterRole] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [snackbar, setSnackbar] = useState({
    open: false,
    message: '',
    severity: 'success' as 'success' | 'error' | 'info',
  });
  const [dialogOpen, setDialogOpen] = useState<DialogType>(null);
  const [formData, setFormData] = useState<UserFormData>(EMPTY_FORM);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Mot de passe
  const [passwordMode, setPasswordMode] = useState<'set' | 'generate'>('set');
  const [passwordData, setPasswordData] = useState({
    old_password: '',
    new_password: '',
    confirm_password: '',
  });
  const [temporaryPassword, setTemporaryPassword] = useState<string | null>(null);

  // Historique
  const [historyTab, setHistoryTab] = useState<'sessions' | 'actions'>('sessions');
  const [sessions, setSessions] = useState<UserSessionItem[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionsPage, setSessionsPage] = useState(0);
  const [sessionsTotal, setSessionsTotal] = useState(0);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [actions, setActions] = useState<UserAction[]>([]);
  const [actionsLoading, setActionsLoading] = useState(false);
  const [actionsPage, setActionsPage] = useState(0);
  const [actionsTotal, setActionsTotal] = useState(0);
  const [actionsError, setActionsError] = useState<string | null>(null);

  const showSnackbar = (message: string, severity: 'success' | 'error' | 'info' = 'success') => {
    setSnackbar({ open: true, message, severity });
  };

  // ------------------------------------------------------------
  // Chargement
  // ------------------------------------------------------------

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api.get('/users/', {
        params: {
          page: page + 1,
          limit: rowsPerPage,
          search: searchTerm || undefined,
          role: filterRole || undefined,
          actif: filterStatus ? filterStatus === 'active' : undefined,
        },
      });
      const data = response.data;
      const list: User[] = Array.isArray(data) ? data : data?.users || data?.items || data?.data || [];
      setUsers(list);
      setTotalUsers(Array.isArray(data) ? list.length : data?.total ?? list.length);
    } catch (error) {
      console.error('Erreur chargement utilisateurs:', error);
      showSnackbar(getErrorMessage(error, 'Erreur lors du chargement des utilisateurs'), 'error');
    } finally {
      setLoading(false);
    }
  }, [page, rowsPerPage, searchTerm, filterRole, filterStatus]);

  const loadBranches = useCallback(async () => {
    try {
      const { data } = await api.get('/branches/', {
        params: { page: 1, limit: 100, is_active: true },
      });
      setBranches(Array.isArray(data) ? data : data?.items || []);
    } catch (error) {
      console.error('Erreur chargement branches:', error);
      showSnackbar('Impossible de charger la liste des branches', 'error');
    }
  }, []);

  const loadCurrentUser = useCallback(async () => {
    try {
      const { data } = await api.get('/users/me/profile');
      const id = data?.id || data?.user?.id;
      if (id) {
        setCurrentUserId(String(id));
        return;
      }
    } catch {
      /* repli sur le localStorage */
    }
    try {
      const stored = JSON.parse(localStorage.getItem('user') || '{}');
      if (stored?.id) setCurrentUserId(String(stored.id));
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    loadBranches();
    loadCurrentUser();
  }, [loadBranches, loadCurrentUser]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const loadSessions = async (userId: string, pageNum = 0) => {
    setSessionsLoading(true);
    setSessionsError(null);
    try {
      const { data } = await api.get(`/users/${userId}/sessions`, {
        params: { page: pageNum + 1, limit: 10 },
      });
      setSessions(data?.items || []);
      setSessionsTotal(data?.total || 0);
      setSessionsPage(pageNum);
    } catch (error) {
      setSessions([]);
      setSessionsError(getErrorMessage(error, "Impossible de charger l'historique des sessions"));
    } finally {
      setSessionsLoading(false);
    }
  };

  const loadActions = async (userId: string, pageNum = 0) => {
    setActionsLoading(true);
    setActionsError(null);
    try {
      const { data } = await api.get(`/user-history/users/${userId}`, {
        params: { page: pageNum + 1, limit: 20 },
      });
      setActions(data?.items || []);
      setActionsTotal(data?.total_actions || 0);
      setActionsPage(pageNum);
    } catch (error) {
      setActions([]);
      setActionsError(getErrorMessage(error, "Impossible de charger l'historique des actions"));
    } finally {
      setActionsLoading(false);
    }
  };

  // ------------------------------------------------------------
  // Helpers
  // ------------------------------------------------------------

  const getRoleColor = (role: string) => AVAILABLE_ROLES.find((r) => r.value === role)?.color || '#999';
  const getRoleLabel = (role: string) => AVAILABLE_ROLES.find((r) => r.value === role)?.label || role;
  const getUserBranchId = (u: User) => u.branch_id || u.active_branch_id || '';
  const getBranchName = (id?: string | null) => branches.find((b) => b.id === id)?.name;
  const isAdminUser = (u: User | null) => !!u && ['admin', 'super_admin', 'superadmin'].includes(u.role);
  const isSelf = (u: User | null) => !!u && !!currentUserId && u.id === currentUserId;

  const resetForm = () => {
    setFormData(EMPTY_FORM);
    setShowPassword(false);
    setFormError(null);
    setSelectedUser(null);
  };

  const resetPasswordState = () => {
    setPasswordData({ old_password: '', new_password: '', confirm_password: '' });
    setTemporaryPassword(null);
    setPasswordMode('set');
  };

  const closeDialog = () => {
    setDialogOpen(null);
    setFormError(null);
  };

  // ------------------------------------------------------------
  // Ouverture des dialogues
  // ------------------------------------------------------------

  const openCreateDialog = () => {
    resetForm();
    const main = branches.find((b) => b.is_main_branch) || (branches.length === 1 ? branches[0] : undefined);
    setFormData({ ...EMPTY_FORM, branch_id: main?.id || '' });
    setDialogOpen('create');
  };

  const openEditDialog = (user: User) => {
    setSelectedUser(user);
    setFormError(null);
    setFormData({
      ...EMPTY_FORM,
      nom_complet: user.nom_complet,
      email: user.email,
      telephone: user.telephone || '',
      role: user.role,
      actif: user.actif,
      branch_id: getUserBranchId(user),
    });
    setDialogOpen('edit');
  };

  const openDeleteDialog = (user: User) => {
    setSelectedUser(user);
    setDialogOpen('delete');
  };

  const openPasswordDialog = (user: User) => {
    setSelectedUser(user);
    resetPasswordState();
    setDialogOpen('password');
  };

  const openHistoryDialog = (user: User) => {
    setSelectedUser(user);
    setHistoryTab('sessions');
    setSessions([]);
    setActions([]);
    setSessionsTotal(0);
    setActionsTotal(0);
    setDialogOpen('history');
    loadSessions(user.id, 0);
    loadActions(user.id, 0);
  };

  // ------------------------------------------------------------
  // Actions
  // ------------------------------------------------------------

  const validateCreate = (): string | null => {
    if (!formData.nom_complet.trim() || formData.nom_complet.trim().length < 2) return 'Le nom complet est obligatoire (2 caractères minimum)';
    if (!formData.email.trim()) return "L'email est obligatoire";
    if (formData.role !== 'admin' && !formData.branch_id) return "Veuillez sélectionner la branche d'affectation";
    if (!formData.password) return 'Le mot de passe est obligatoire';
    if (formData.password.length < 8) return 'Le mot de passe doit contenir au moins 8 caractères';
    if (formData.password !== formData.confirm_password) return 'Les mots de passe ne correspondent pas';
    return null;
  };

  const handleCreateUser = async () => {
    const error = validateCreate();
    if (error) {
      setFormError(error);
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      await api.post('/users/', {
        full_name: formData.nom_complet.trim(),
        email: formData.email.trim().toLowerCase(),
        password: formData.password,
        role: formData.role,
        telephone: formData.telephone.trim() || undefined,
        branch_id: formData.role === 'admin' ? undefined : formData.branch_id,
        is_active: formData.actif,
      });
      showSnackbar('Utilisateur créé avec succès');
      closeDialog();
      resetForm();
      loadUsers();
    } catch (err) {
      setFormError(getErrorMessage(err, 'Erreur lors de la création'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateUser = async () => {
    if (!selectedUser) return;
    if (!formData.nom_complet.trim() || formData.nom_complet.trim().length < 2) {
      setFormError('Le nom complet est obligatoire (2 caractères minimum)');
      return;
    }
    if (formData.role !== 'admin' && !formData.branch_id) {
      setFormError("Veuillez sélectionner la branche d'affectation");
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const payload: Record<string, unknown> = {
        nom_complet: formData.nom_complet.trim(),
        email: formData.email.trim().toLowerCase(),
        telephone: formData.telephone.trim() || undefined,
        role: formData.role,
        actif: formData.actif,
      };
      if (formData.role !== 'admin' && formData.branch_id !== getUserBranchId(selectedUser)) {
        payload.active_branch_id = formData.branch_id;
      }
      await api.put(`/users/${selectedUser.id}`, payload);
      showSnackbar('Utilisateur modifié avec succès');
      closeDialog();
      resetForm();
      loadUsers();
    } catch (err) {
      setFormError(getErrorMessage(err, 'Erreur lors de la modification'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteUser = async () => {
    if (!selectedUser) return;
    setSubmitting(true);
    try {
      const { data } = await api.delete(`/users/${selectedUser.id}`);
      if (data?.deactivated) {
        showSnackbar(data.message || 'Compte désactivé (données liées)', 'info');
      } else {
        showSnackbar('Utilisateur supprimé avec succès');
      }
      closeDialog();
      setSelectedUser(null);
      if (users.length === 1 && page > 0) setPage(page - 1);
      else loadUsers();
    } catch (err) {
      showSnackbar(getErrorMessage(err, 'Erreur lors de la suppression'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleChangePassword = async () => {
    if (!selectedUser) return;
    const own = isSelf(selectedUser);

    if (passwordData.new_password.length < 8) {
      showSnackbar('Le mot de passe doit contenir au moins 8 caractères', 'error');
      return;
    }
    if (passwordData.new_password !== passwordData.confirm_password) {
      showSnackbar('Les mots de passe ne correspondent pas', 'error');
      return;
    }
    if (own && !passwordData.old_password) {
      showSnackbar('Veuillez saisir votre mot de passe actuel', 'error');
      return;
    }

    setSubmitting(true);
    try {
      if (own) {
        await api.post('/users/me/change-password', {
          old_password: passwordData.old_password,
          new_password: passwordData.new_password,
        });
        showSnackbar('Votre mot de passe a été modifié');
      } else {
        await api.post(`/users/${selectedUser.id}/change-password`, {
          new_password: passwordData.new_password,
        });
        showSnackbar(`Mot de passe modifié pour ${selectedUser.nom_complet}`);
      }
      closeDialog();
      resetPasswordState();
    } catch (err) {
      showSnackbar(getErrorMessage(err, 'Erreur lors du changement de mot de passe'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async () => {
    if (!selectedUser) return;
    setSubmitting(true);
    try {
      const { data } = await api.post(`/users/${selectedUser.id}/reset-password`);
      setTemporaryPassword(data?.temporary_password || null);
      showSnackbar('Mot de passe réinitialisé');
    } catch (err) {
      showSnackbar(getErrorMessage(err, 'Erreur lors de la réinitialisation'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const copyTemporaryPassword = async () => {
    if (!temporaryPassword) return;
    try {
      await navigator.clipboard.writeText(temporaryPassword);
      showSnackbar('Mot de passe copié');
    } catch {
      showSnackbar('Copie impossible, copiez-le manuellement', 'error');
    }
  };

  // ------------------------------------------------------------
  // Rendu
  // ------------------------------------------------------------

  const passwordMismatch = formData.confirm_password !== '' && formData.password !== formData.confirm_password;
  const selectedIsSelf = isSelf(selectedUser);

  const passwordAdornment = (
    <InputAdornment position="end">
      <IconButton size="small" onClick={() => setShowPassword((v) => !v)} edge="end">
        {showPassword ? <VisibilityOffIcon fontSize="small" /> : <VisibilityIcon fontSize="small" />}
      </IconButton>
    </InputAdornment>
  );

  return (
    <Box sx={{ p: 3, bgcolor: '#f5f5f5', minHeight: '100vh' }}>
      {/* En-tête */}
      <Card sx={{ mb: 3, borderRadius: 2 }}>
        <CardContent>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
              <PeopleIcon sx={{ fontSize: 40, color: 'primary.main' }} />
              <Box>
                <Typography variant="h5" sx={{ fontWeight: 'bold' }}>
                  Gestion des Utilisateurs
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Gérez les utilisateurs, leur branche d'affectation, leurs accès et leurs sessions
                </Typography>
              </Box>
            </Box>
            <Box sx={{ display: 'flex', gap: 2 }}>
              <Button variant="outlined" startIcon={<RefreshIcon />} onClick={loadUsers} disabled={loading}>
                Actualiser
              </Button>
              <Button variant="contained" startIcon={<AddIcon />} onClick={openCreateDialog}>
                Nouvel Utilisateur
              </Button>
            </Box>
          </Box>
        </CardContent>
      </Card>

      {/* Filtres */}
      <Card sx={{ mb: 3, borderRadius: 2 }}>
        <CardContent>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'center' }}>
            <Box sx={{ flex: { xs: '1 1 100%', md: '1 1 300px' }, minWidth: 200 }}>
              <TextField
                fullWidth
                size="small"
                placeholder="Rechercher par nom, email ou téléphone..."
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setPage(0);
                }}
                slotProps={{
                  input: {
                    startAdornment: (
                      <InputAdornment position="start">
                        <SearchIcon />
                      </InputAdornment>
                    ),
                  },
                }}
              />
            </Box>
            <FormControl size="small" sx={{ minWidth: 150 }}>
              <InputLabel>Rôle</InputLabel>
              <Select
                value={filterRole}
                label="Rôle"
                onChange={(e) => {
                  setFilterRole(e.target.value);
                  setPage(0);
                }}
              >
                <MenuItem value="">Tous</MenuItem>
                {AVAILABLE_ROLES.map((role) => (
                  <MenuItem key={role.value} value={role.value}>
                    {role.label}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <FormControl size="small" sx={{ minWidth: 150 }}>
              <InputLabel>Statut</InputLabel>
              <Select
                value={filterStatus}
                label="Statut"
                onChange={(e) => {
                  setFilterStatus(e.target.value);
                  setPage(0);
                }}
              >
                <MenuItem value="">Tous</MenuItem>
                <MenuItem value="active">Actif</MenuItem>
                <MenuItem value="inactive">Inactif</MenuItem>
              </Select>
            </FormControl>
            <Typography variant="caption" color="text.secondary">
              {totalUsers} utilisateur{totalUsers > 1 ? 's' : ''}
            </Typography>
          </Box>
        </CardContent>
      </Card>

      {/* Tableau */}
      <Card sx={{ borderRadius: 2 }}>
        <TableContainer>
          <Table>
            <TableHead sx={{ bgcolor: '#fafafa' }}>
              <TableRow>
                <TableCell>Utilisateur</TableCell>
                <TableCell>Contact</TableCell>
                <TableCell>Rôle</TableCell>
                <TableCell>Branche</TableCell>
                <TableCell>Statut</TableCell>
                <TableCell>Dernière connexion</TableCell>
                <TableCell>Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={7} align="center" sx={{ py: 8 }}>
                    <CircularProgress />
                  </TableCell>
                </TableRow>
              ) : users.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} align="center" sx={{ py: 8 }}>
                    <Typography color="text.secondary">Aucun utilisateur trouvé</Typography>
                  </TableCell>
                </TableRow>
              ) : (
                users.map((user) => {
                  const branchName = getBranchName(getUserBranchId(user));
                  return (
                    <TableRow key={user.id} hover>
                      <TableCell>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                          <Avatar sx={{ bgcolor: getRoleColor(user.role) }}>
                            {(user.nom_complet || user.email || '?').charAt(0).toUpperCase()}
                          </Avatar>
                          <Box>
                            <Typography variant="body1" sx={{ fontWeight: 'medium' }}>
                              {user.nom_complet}
                              {isSelf(user) && <Chip label="Vous" size="small" sx={{ ml: 1 }} />}
                            </Typography>
                            <Typography variant="caption" color="text.secondary" component="div">
                              {user.email}
                            </Typography>
                          </Box>
                        </Box>
                      </TableCell>
                      <TableCell>
                        {user.telephone && (
                          <Typography variant="body2" sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                            <PhoneIcon sx={{ fontSize: 14 }} /> {user.telephone}
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell>
                        <Chip
                          label={getRoleLabel(user.role)}
                          size="small"
                          sx={{
                            bgcolor: `${getRoleColor(user.role)}20`,
                            color: getRoleColor(user.role),
                            fontWeight: 'medium',
                          }}
                        />
                      </TableCell>
                      <TableCell>
                        {branchName ? (
                          <Chip icon={<StoreIcon />} label={branchName} size="small" variant="outlined" />
                        ) : (
                          <Typography variant="caption" color="text.secondary">
                            {isAdminUser(user) ? 'Toutes les branches' : 'Non affecté'}
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell>
                        <Chip
                          label={user.actif ? 'Actif' : 'Inactif'}
                          size="small"
                          color={user.actif ? 'success' : 'default'}
                          variant="outlined"
                        />
                      </TableCell>
                      <TableCell>
                        <Typography variant="caption" color="text.secondary">
                          {user.last_login ? formatDateTime(user.last_login) : 'Jamais'}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Box sx={{ display: 'flex', gap: 0.5 }}>
                          <Tooltip title="Modifier">
                            <IconButton size="small" onClick={() => openEditDialog(user)}>
                              <EditIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Mot de passe">
                            <IconButton size="small" onClick={() => openPasswordDialog(user)}>
                              <KeyIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Historique des sessions">
                            <IconButton size="small" onClick={() => openHistoryDialog(user)}>
                              <HistoryIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title={isSelf(user) ? 'Vous ne pouvez pas supprimer votre compte' : 'Supprimer'}>
                            <span>
                              <IconButton
                                size="small"
                                color="error"
                                disabled={isSelf(user)}
                                onClick={() => openDeleteDialog(user)}
                              >
                                <DeleteIcon fontSize="small" />
                              </IconButton>
                            </span>
                          </Tooltip>
                        </Box>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>
        <TablePagination
          component="div"
          count={totalUsers}
          page={page}
          onPageChange={(_, newPage) => setPage(newPage)}
          rowsPerPage={rowsPerPage}
          onRowsPerPageChange={(e) => {
            setRowsPerPage(parseInt(e.target.value, 10));
            setPage(0);
          }}
          labelRowsPerPage="Lignes par page"
          labelDisplayedRows={({ from, to, count }) => `${from}-${to} sur ${count}`}
        />
      </Card>

      {/* Dialog Création / Modification */}
      <Dialog open={dialogOpen === 'create' || dialogOpen === 'edit'} onClose={closeDialog} maxWidth="sm" fullWidth>
        <DialogTitle>
          {dialogOpen === 'create' ? 'Créer un utilisateur' : "Modifier l'utilisateur"}
          <IconButton aria-label="close" onClick={closeDialog} sx={{ position: 'absolute', right: 8, top: 8 }}>
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mt: 1 }}>
            {formError && <Alert severity="error">{formError}</Alert>}

            <TextField
              fullWidth
              required
              label="Nom complet"
              value={formData.nom_complet}
              onChange={(e) => setFormData({ ...formData, nom_complet: e.target.value })}
            />
            <TextField
              fullWidth
              required
              label="Email"
              type="email"
              value={formData.email}
              onChange={(e) => setFormData({ ...formData, email: e.target.value })}
            />
            <TextField
              fullWidth
              label="Téléphone"
              value={formData.telephone}
              onChange={(e) => setFormData({ ...formData, telephone: e.target.value })}
            />

            <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
              <FormControl fullWidth required sx={{ flex: '1 1 200px' }}>
                <InputLabel>Rôle</InputLabel>
                <Select
                  value={formData.role}
                  label="Rôle"
                  disabled={dialogOpen === 'edit' && isSelf(selectedUser)}
                  onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                >
                  {AVAILABLE_ROLES.map((role) => (
                    <MenuItem key={role.value} value={role.value}>
                      {role.label}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>

              {formData.role === 'admin' && (
                <Alert severity="info" sx={{ flex: '1 1 100%' }}>
                  Un administrateur a accès à toute l'entreprise et n'est rattaché à aucune branche : il choisit la
                  branche sur laquelle il travaille.
                </Alert>
              )}

              {formData.role !== 'admin' && (
                <FormControl
                  fullWidth
                  required
                  sx={{ flex: '1 1 200px' }}
                  error={!formData.branch_id && !!formError}
                >
                  <InputLabel>Branche d'affectation</InputLabel>
                  <Select
                    value={formData.branch_id}
                    label="Branche d'affectation"
                    onChange={(e) => setFormData({ ...formData, branch_id: e.target.value })}
                  >
                    {branches.map((b) => (
                      <MenuItem key={b.id} value={b.id}>
                        {b.name}
                        {b.city ? ` — ${b.city}` : ''}
                        {b.is_main_branch ? ' (principale)' : ''}
                      </MenuItem>
                    ))}
                  </Select>
                  <FormHelperText>
                    {branches.length === 0 ? "Aucune branche disponible : créez d'abord une branche" : "L'utilisateur travaillera sur cette branche"}
                  </FormHelperText>
                </FormControl>
              )}
            </Box>

            {dialogOpen === 'create' && (
              <>
                <TextField
                  fullWidth
                  required
                  label="Mot de passe"
                  type={showPassword ? 'text' : 'password'}
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  helperText="8 caractères minimum"
                  slotProps={{ input: { endAdornment: passwordAdornment } }}
                />
                <TextField
                  fullWidth
                  required
                  label="Confirmer le mot de passe"
                  type={showPassword ? 'text' : 'password'}
                  value={formData.confirm_password}
                  onChange={(e) => setFormData({ ...formData, confirm_password: e.target.value })}
                  error={passwordMismatch}
                  helperText={passwordMismatch ? 'Les mots de passe ne correspondent pas' : ''}
                />
              </>
            )}

            <FormControlLabel
              control={
                <Switch
                  checked={formData.actif}
                  disabled={dialogOpen === 'edit' && isSelf(selectedUser)}
                  onChange={(e) => setFormData({ ...formData, actif: e.target.checked })}
                />
              }
              label="Compte actif"
            />
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeDialog}>Annuler</Button>
          <Button
            variant="contained"
            onClick={dialogOpen === 'create' ? handleCreateUser : handleUpdateUser}
            disabled={submitting}
          >
            {submitting ? <CircularProgress size={20} /> : dialogOpen === 'create' ? 'Créer' : 'Enregistrer'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Dialog Suppression */}
      <Dialog open={dialogOpen === 'delete'} onClose={closeDialog}>
        <DialogTitle>Confirmer la suppression</DialogTitle>
        <DialogContent>
          <Typography>
            Êtes-vous sûr de vouloir supprimer <strong>{selectedUser?.nom_complet}</strong> ({selectedUser?.email}) ?
          </Typography>
          <Alert severity="warning" sx={{ mt: 2 }}>
            Si cet utilisateur a déjà effectué des opérations (ventes, stock...), son compte sera désactivé au lieu
            d'être supprimé afin de conserver l'historique.
          </Alert>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeDialog}>Annuler</Button>
          <Button onClick={handleDeleteUser} color="error" variant="contained" disabled={submitting}>
            {submitting ? <CircularProgress size={20} /> : 'Supprimer'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Dialog Mot de passe */}
      <Dialog
        open={dialogOpen === 'password'}
        onClose={() => {
          closeDialog();
          resetPasswordState();
        }}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>
          Mot de passe - {selectedUser?.nom_complet}
          <IconButton
            aria-label="close"
            onClick={() => {
              closeDialog();
              resetPasswordState();
            }}
            sx={{ position: 'absolute', right: 8, top: 8 }}
          >
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent>
          {!selectedIsSelf && (
            <ToggleButtonGroup
              exclusive
              fullWidth
              size="small"
              value={passwordMode}
              onChange={(_, v: 'set' | 'generate' | null) => {
                if (v) {
                  setPasswordMode(v);
                  setTemporaryPassword(null);
                }
              }}
              sx={{ mb: 2, mt: 1 }}
            >
              <ToggleButton value="set">Définir un mot de passe</ToggleButton>
              <ToggleButton value="generate">Générer un mot de passe temporaire</ToggleButton>
            </ToggleButtonGroup>
          )}

          {passwordMode === 'generate' && !selectedIsSelf ? (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {temporaryPassword ? (
                <>
                  <Alert severity="success">
                    Mot de passe réinitialisé. Communiquez-le à l'utilisateur : il ne sera plus affiché.
                  </Alert>
                  <TextField
                    fullWidth
                    value={temporaryPassword}
                    label="Mot de passe temporaire"
                    slotProps={{
                      input: {
                        readOnly: true,
                        endAdornment: (
                          <InputAdornment position="end">
                            <Tooltip title="Copier">
                              <IconButton onClick={copyTemporaryPassword} edge="end">
                                <CopyIcon />
                              </IconButton>
                            </Tooltip>
                          </InputAdornment>
                        ),
                      },
                    }}
                  />
                </>
              ) : (
                <Alert severity="warning">
                  Un mot de passe aléatoire sera généré et remplacera immédiatement l'ancien.
                </Alert>
              )}
            </Box>
          ) : (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <Alert severity="info">
                {selectedIsSelf
                  ? 'Pour modifier votre propre mot de passe, saisissez votre mot de passe actuel.'
                  : 'Minimum 8 caractères.'}
              </Alert>
              {selectedIsSelf && (
                <TextField
                  fullWidth
                  required
                  type="password"
                  label="Mot de passe actuel"
                  value={passwordData.old_password}
                  onChange={(e) => setPasswordData({ ...passwordData, old_password: e.target.value })}
                />
              )}
              <TextField
                fullWidth
                required
                type={showPassword ? 'text' : 'password'}
                label="Nouveau mot de passe"
                value={passwordData.new_password}
                onChange={(e) => setPasswordData({ ...passwordData, new_password: e.target.value })}
                slotProps={{ input: { endAdornment: passwordAdornment } }}
              />
              <TextField
                fullWidth
                required
                type={showPassword ? 'text' : 'password'}
                label="Confirmer le nouveau mot de passe"
                value={passwordData.confirm_password}
                onChange={(e) => setPasswordData({ ...passwordData, confirm_password: e.target.value })}
                error={passwordData.confirm_password !== '' && passwordData.new_password !== passwordData.confirm_password}
                helperText={
                  passwordData.confirm_password !== '' && passwordData.new_password !== passwordData.confirm_password
                    ? 'Les mots de passe ne correspondent pas'
                    : ''
                }
              />
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => {
              closeDialog();
              resetPasswordState();
            }}
          >
            {temporaryPassword ? 'Fermer' : 'Annuler'}
          </Button>
          {passwordMode === 'generate' && !selectedIsSelf ? (
            !temporaryPassword && (
              <Button variant="contained" color="warning" onClick={handleResetPassword} disabled={submitting}>
                {submitting ? <CircularProgress size={20} /> : 'Réinitialiser'}
              </Button>
            )
          ) : (
            <Button
              variant="contained"
              onClick={handleChangePassword}
              disabled={
                submitting ||
                !passwordData.new_password ||
                passwordData.new_password !== passwordData.confirm_password
              }
            >
              {submitting ? <CircularProgress size={20} /> : 'Changer'}
            </Button>
          )}
        </DialogActions>
      </Dialog>

      {/* Dialog Historique */}
      <Dialog open={dialogOpen === 'history'} onClose={closeDialog} maxWidth="lg" fullWidth>
        <DialogTitle>
          Historique - {selectedUser?.nom_complet}
          <IconButton aria-label="close" onClick={closeDialog} sx={{ position: 'absolute', right: 8, top: 8 }}>
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent>
          <Tabs value={historyTab} onChange={(_, v) => setHistoryTab(v)} sx={{ mb: 2 }}>
            <Tab value="sessions" label={`Sessions (${sessionsTotal})`} />
            <Tab value="actions" label={`Actions (${actionsTotal})`} />
          </Tabs>

          {historyTab === 'sessions' && (
            <>
              {sessionsLoading ? (
                <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
                  <CircularProgress />
                </Box>
              ) : sessionsError ? (
                <Alert severity="error">{sessionsError}</Alert>
              ) : sessions.length === 0 ? (
                <Typography color="text.secondary" align="center" sx={{ py: 4 }}>
                  Aucune session enregistrée. Les sessions apparaissent à partir de la prochaine connexion de l'utilisateur.
                </Typography>
              ) : (
                <>
                  <TableContainer component={Paper}>
                    <Table size="small">
                      <TableHead>
                        <TableRow>
                          <TableCell>Connexion</TableCell>
                          <TableCell>Dernière activité</TableCell>
                          <TableCell>Durée</TableCell>
                          <TableCell>Appareil</TableCell>
                          <TableCell>IP</TableCell>
                          <TableCell>Branche</TableCell>
                          <TableCell>Statut</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {sessions.map((s) => (
                          <TableRow key={s.id} hover>
                            <TableCell sx={{ whiteSpace: 'nowrap' }}>
                              {formatDateTime(s.login_time, 'DD/MM/YYYY HH:mm:ss')}
                            </TableCell>
                            <TableCell sx={{ whiteSpace: 'nowrap' }}>
                              {formatDateTime(s.last_activity, 'DD/MM/YYYY HH:mm:ss')}
                            </TableCell>
                            <TableCell>{formatDuration(s.duration_minutes)}</TableCell>
                            <TableCell>
                              {[s.browser, s.os].filter(Boolean).join(' / ') || '—'}
                              {s.device_type ? ` (${s.device_type})` : ''}
                            </TableCell>
                            <TableCell>{s.ip_address || '—'}</TableCell>
                            <TableCell>{s.branch_name || '—'}</TableCell>
                            <TableCell>
                              <Chip
                                size="small"
                                variant="outlined"
                                label={s.is_online ? 'En ligne' : s.is_active ? 'Inactive' : 'Terminée'}
                                color={s.is_online ? 'success' : 'default'}
                              />
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableContainer>
                  <TablePagination
                    component="div"
                    count={sessionsTotal}
                    page={sessionsPage}
                    onPageChange={(_, p) => selectedUser && loadSessions(selectedUser.id, p)}
                    rowsPerPage={10}
                    rowsPerPageOptions={[10]}
                    labelDisplayedRows={({ from, to, count }) => `${from}-${to} sur ${count}`}
                  />
                </>
              )}
            </>
          )}

          {historyTab === 'actions' && (
            <>
              {actionsLoading ? (
                <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
                  <CircularProgress />
                </Box>
              ) : actionsError ? (
                <Alert severity="error">{actionsError}</Alert>
              ) : actions.length === 0 ? (
                <Typography color="text.secondary" align="center" sx={{ py: 4 }}>
                  Aucune action enregistrée
                </Typography>
              ) : (
                <>
                  <TableContainer component={Paper}>
                    <Table size="small">
                      <TableHead>
                        <TableRow>
                          <TableCell>Date</TableCell>
                          <TableCell>Action</TableCell>
                          <TableCell>Module</TableCell>
                          <TableCell>Description</TableCell>
                          <TableCell>Statut</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {actions.map((a) => (
                          <TableRow key={a.id} hover>
                            <TableCell sx={{ whiteSpace: 'nowrap' }}>
                              {formatDateTime(a.created_at, 'DD/MM/YYYY HH:mm:ss')}
                            </TableCell>
                            <TableCell>
                              <Chip label={a.action_type} size="small" variant="outlined" />
                            </TableCell>
                            <TableCell>
                              <Chip label={a.module} size="small" variant="outlined" />
                            </TableCell>
                            <TableCell>{a.action_description}</TableCell>
                            <TableCell>
                              <Chip
                                label={a.status}
                                size="small"
                                color={a.status === 'success' ? 'success' : 'error'}
                                variant="outlined"
                              />
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableContainer>
                  <TablePagination
                    component="div"
                    count={actionsTotal}
                    page={actionsPage}
                    onPageChange={(_, p) => selectedUser && loadActions(selectedUser.id, p)}
                    rowsPerPage={20}
                    rowsPerPageOptions={[20]}
                    labelDisplayedRows={({ from, to, count }) => `${from}-${to} sur ${count}`}
                  />
                </>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>

      <Snackbar
        open={snackbar.open}
        autoHideDuration={6000}
        onClose={() => setSnackbar({ ...snackbar, open: false })}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert severity={snackbar.severity} onClose={() => setSnackbar({ ...snackbar, open: false })}>
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
};

export default UserPageControl;
