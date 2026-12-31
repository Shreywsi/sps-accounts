import API from "./axios";

export const getStaffCategories = () => API.get("/staff/categories/");

export const createStaffCategory = (data) =>
  API.post("/staff/categories/", data);

export const updateStaffCategory = (id, data) =>
  API.patch(`/staff/categories/${id}/`, data);

export const deleteStaffCategory = (id) =>
  API.delete(`/staff/categories/${id}/`);

export const getEmployees = (params = {}) =>
  API.get("/staff/employees/", { params });

export const getEmployeeById = (id) => API.get(`/staff/employees/${id}/`);

export const createEmployee = (data) => API.post("/staff/employees/", data);

export const updateEmployee = (id, data) =>
  API.patch(`/staff/employees/${id}/`, data);

export const deleteEmployee = (id) => API.delete(`/staff/employees/${id}/`);

export const revokeEmployeeAccess = (id) =>
  API.post(`/staff/employees/${id}/revoke-access/`);
