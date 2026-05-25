import axios from "axios";
import { JiraConfig, JiraIssue } from "../types/jira";

export async function fetchJira(config: JiraConfig, path: string, params: any = {}, method = "GET", data: any = null) {
  try {
    const response = await axios.post("/api/jira/proxy", {
      ...config,
      path,
      params,
      method,
      data,
    });
    return response.data;
  } catch (error: any) {
    throw error.response?.data || error;
  }
}

export async function testConnection(config: JiraConfig) {
  return fetchJira(config, "/rest/api/2/myself");
}

export async function searchIssues(config: JiraConfig, jql: string, expand: string[] = [], fields: string[] = ["*all"]) {
  let issues: JiraIssue[] = [];
  let startAt = 0;
  const maxResults = 50;
  let total = 0;

  do {
    const data = await fetchJira(config, "/rest/api/2/search", {
      jql,
      expand: expand.join(","),
      fields: fields.join(","),
      startAt,
      maxResults,
    });
    issues = issues.concat(data.issues);
    total = data.total;
    startAt += maxResults;
  } while (issues.length < total && startAt < 1500); // Limit to 1500 for performance and safety

  return issues;
}

export async function getChangelog(config: JiraConfig, issueId: string) {
  return fetchJira(config, `/rest/api/2/issue/${issueId}/changelog`);
}

export async function updateIssue(config: JiraConfig, issueId: string, data: any) {
  return fetchJira(config, `/rest/api/2/issue/${issueId}`, {}, 'PUT', data);
}

export async function moveIssueToSprint(config: JiraConfig, sprintId: number, issueIds: string[]) {
  return fetchJira(config, `/rest/agile/1.0/sprint/${sprintId}/issue`, {}, 'POST', { issues: issueIds });
}

export async function moveIssueToBacklog(config: JiraConfig, issueIds: string[]) {
  return fetchJira(config, `/rest/agile/1.0/backlog/issue`, {}, 'POST', { issues: issueIds });
}

export async function addIssueComment(config: JiraConfig, issueId: string, comment: string) {
  return fetchJira(config, `/rest/api/2/issue/${issueId}/comment`, {}, 'POST', { body: comment });
}
