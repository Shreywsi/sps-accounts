import API from "./axios";

export const getStudents = (params = {}) =>
  API.get("/students/", { params });

export const getStudentById = (id) =>
  API.get(`/students/${id}/`);

export const createStudent = (data) =>
  API.post("/students/", data);

export const updateStudent = (id, data) =>
  API.put(`/students/${id}/`, data);

export const deleteStudent = (id) =>
  API.delete(`/students/${id}/`);

export const setStudentActive = (id, isActive) =>
  API.patch(`/students/${id}/`, { is_active: isActive });