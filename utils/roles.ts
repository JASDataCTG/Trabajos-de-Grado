import { ProjectTeacher, TeacherRole } from '../types';

const normalizeRoleText = (roleName: string): string =>
    String(roleName || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();

export const isEvaluatorRoleName = (roleName: string): boolean => {
    const n = normalizeRoleText(roleName);
    if (!n) return false;
    return (
        n.includes('evaluador') ||
        n.includes('jurado') ||
        n.includes('revisor') ||
        n.includes('lector')
    );
};

export const isTutorRoleName = (roleName: string): boolean => {
    const n = normalizeRoleText(roleName);
    if (!n) return false;
    return (
        n.includes('tutor') ||
        n.includes('director') ||
        n.includes('asesor')
    );
};

export const isGradingRoleName = (roleName: string): boolean =>
    isEvaluatorRoleName(roleName) || isTutorRoleName(roleName);

export interface TeacherGradingAccess {
    canGrade: boolean;
    canGradeReviewer1: boolean;
    canGradeReviewer2: boolean;
    reviewerSlot: 1 | 2 | 'both' | null;
    isTutorRole: boolean;
    roleLabel: string | null;
}

export const getTeacherGradingAccessForProject = (
    projectId: string,
    projectTeachers: Pick<ProjectTeacher, 'projectId' | 'teacherId' | 'roleId'>[],
    roles: Pick<TeacherRole, 'id' | 'name'>[],
    teacherId?: string | null
): TeacherGradingAccess => {
    if (!projectId || !teacherId) {
        return {
            canGrade: false,
            canGradeReviewer1: false,
            canGradeReviewer2: false,
            reviewerSlot: null,
            isTutorRole: false,
            roleLabel: null
        };
    }

    const projectAssignments = projectTeachers.filter(pt => pt.projectId === projectId);
    const userAssignments = projectAssignments.filter(pt => pt.teacherId === teacherId);

    if (userAssignments.length === 0) {
        return {
            canGrade: false,
            canGradeReviewer1: false,
            canGradeReviewer2: false,
            reviewerSlot: null,
            isTutorRole: false,
            roleLabel: null
        };
    }

    const getRoleName = (roleId: string) => roles.find(r => r.id === roleId)?.name || '';
    const userRoleNames = Array.from(
        new Set(userAssignments.map(a => getRoleName(a.roleId)).filter(Boolean))
    );
    const combinedRoleLabel = userRoleNames.join(' / ') || null;

    // Tutores, cotutores, directores, codirectores y asesores pueden evaluar en cualquier casilla de calificación
    const hasTutorRole = userRoleNames.some(isTutorRoleName);
    if (hasTutorRole) {
        return {
            canGrade: true,
            canGradeReviewer1: true,
            canGradeReviewer2: true,
            reviewerSlot: 'both',
            isTutorRole: true,
            roleLabel: combinedRoleLabel
        };
    }

    // Evaluadores / jurados / revisores / lectores
    const evaluatorAssignments = projectAssignments.filter(pt => isEvaluatorRoleName(getRoleName(pt.roleId)));
    const userEvaluatorAssignments = evaluatorAssignments.filter(ea => ea.teacherId === teacherId);

    if (userEvaluatorAssignments.length === 0) {
        return {
            canGrade: false,
            canGradeReviewer1: false,
            canGradeReviewer2: false,
            reviewerSlot: null,
            isTutorRole: false,
            roleLabel: combinedRoleLabel
        };
    }

    const hasRol1 = userEvaluatorAssignments.some(ea => getRoleName(ea.roleId).includes('1'));
    const hasRol2 = userEvaluatorAssignments.some(ea => getRoleName(ea.roleId).includes('2'));

    if (hasRol1 && hasRol2) {
        return {
            canGrade: true,
            canGradeReviewer1: true,
            canGradeReviewer2: true,
            reviewerSlot: 'both',
            isTutorRole: false,
            roleLabel: combinedRoleLabel
        };
    }
    if (hasRol1) {
        return {
            canGrade: true,
            canGradeReviewer1: true,
            canGradeReviewer2: false,
            reviewerSlot: 1,
            isTutorRole: false,
            roleLabel: combinedRoleLabel
        };
    }
    if (hasRol2) {
        return {
            canGrade: true,
            canGradeReviewer1: false,
            canGradeReviewer2: true,
            reviewerSlot: 2,
            isTutorRole: false,
            roleLabel: combinedRoleLabel
        };
    }

    const uniqueEvaluatorIds = Array.from(new Set(evaluatorAssignments.map(ea => ea.teacherId))).sort((a, b) =>
        a.localeCompare(b)
    );
    const userIndex = uniqueEvaluatorIds.indexOf(teacherId);

    if (userIndex === 0) {
        return {
            canGrade: true,
            canGradeReviewer1: true,
            canGradeReviewer2: false,
            reviewerSlot: 1,
            isTutorRole: false,
            roleLabel: combinedRoleLabel
        };
    }
    if (userIndex === 1) {
        return {
            canGrade: true,
            canGradeReviewer1: false,
            canGradeReviewer2: true,
            reviewerSlot: 2,
            isTutorRole: false,
            roleLabel: combinedRoleLabel
        };
    }

    return {
        canGrade: true,
        canGradeReviewer1: true,
        canGradeReviewer2: true,
        reviewerSlot: 'both',
        isTutorRole: false,
        roleLabel: combinedRoleLabel
    };
};
